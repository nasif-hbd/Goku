import glob
import json
import os

import pytest
import yaml

pytest.importorskip("datasets")

from goku_llm.data import download as dl  # noqa: E402
from goku_llm.data.prepare import iter_records, load_mix, prepare_pretrain  # noqa: E402

from .helpers import hub_source, make_tokenizer, spy_on_streams  # noqa: E402


def write_mix(tmp_path, sources, **top):
    p = tmp_path / "mix.yaml"
    p.write_text(yaml.safe_dump({**top, "sources": sources}, sort_keys=False))
    return str(p)


def downloaded(out, name):
    return [json.loads(line) for p in sorted(glob.glob(os.path.join(out, name, "part-*.jsonl"))) for line in open(p)]


def streamed(mix, name):
    spec = next(s for s in load_mix(mix) if s.name == name)
    return [r["text"] for r in iter_records(spec)]


def size(out, name):
    return sum(os.path.getsize(p) for p in glob.glob(os.path.join(out, name, "part-*.jsonl")))


def test_the_budget_is_split_by_weight_and_only_needed_fields_are_kept(tmp_path):
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 3000, weight=3, keep_fields=["url"], license="CC0"),
                               hub_source(tmp_path, "math", 3000, weight=1)], val_fraction=0.05)
    out = str(tmp_path / "raw")
    new_mix = dl.download_mix(mix, out, gb=0.0002, part_mb=0.02)

    for name, budget in (("web", 150_000), ("math", 50_000)):
        assert budget <= size(out, name) < budget + 2_000
    web, math = downloaded(out, "web"), downloaded(out, "math")
    assert set(web[0]) == {"text", "url"} and set(math[0]) == {"text"}
    assert [r["text"] for r in web] == streamed(mix, "web")[:len(web)]  # in order, from the start

    new = {s.name: s for s in load_mix(new_mix)}
    assert new["web"].hf_dataset is None and new["web"].files and new["web"].weight == 3
    assert new["web"].license == "CC0"
    assert streamed(new_mix, "web") == [r["text"] for r in web]
    assert yaml.safe_load(open(new_mix))["val_fraction"] == 0.05


def test_an_interrupted_download_resumes_without_gaps_or_repeats(tmp_path, monkeypatch):
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 3000)])
    dl.download_mix(mix, str(tmp_path / "whole"), gb=0.0003, part_mb=0.02)

    real = dl.iter_records

    def dies_after_700(spec, *a, **k):
        for i, r in enumerate(real(spec, *a, **k)):
            if i == 700:
                raise KeyboardInterrupt
            yield r

    monkeypatch.setattr(dl, "iter_records", dies_after_700)
    with pytest.raises(KeyboardInterrupt):
        dl.download_mix(mix, str(tmp_path / "cut"), gb=0.0003, part_mb=0.02)
    monkeypatch.setattr(dl, "iter_records", real)
    assert 0 < len(downloaded(str(tmp_path / "cut"), "web")) <= 700
    dl.download_mix(mix, str(tmp_path / "cut"), gb=0.0003, part_mb=0.02)

    assert downloaded(str(tmp_path / "cut"), "web") == downloaded(str(tmp_path / "whole"), "web")
    assert not glob.glob(str(tmp_path / "cut" / "web" / "*.tmp"))


def test_a_bigger_budget_later_adds_to_what_is_there(tmp_path):
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 3000)])
    out = str(tmp_path / "raw")
    dl.download_mix(mix, out, gb=0.0001, part_mb=0.02)
    first = downloaded(out, "web")
    dl.download_mix(mix, out, gb=0.0003, part_mb=0.02)
    dl.download_mix(mix, str(tmp_path / "fresh"), gb=0.0003, part_mb=0.02)
    got = downloaded(out, "web")
    assert got[:len(first)] == first and len(got) > len(first)
    assert [r["text"] for r in got] == [r["text"] for r in downloaded(str(tmp_path / "fresh"), "web")]


def test_everything_is_downloaded_when_there_is_no_budget(tmp_path):
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 500)])
    out = str(tmp_path / "raw")
    dl.download_mix(mix, out, gb=0, part_mb=0.02)
    assert [r["text"] for r in downloaded(out, "web")] == streamed(mix, "web")
    assert len(downloaded(out, "web")) == 500
    dl.download_mix(mix, out, gb=0, part_mb=0.02)  # a second run finds it complete
    assert len(downloaded(out, "web")) == 500


def test_not_enough_disk_space_stops_before_downloading(tmp_path, monkeypatch):
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 100)])
    monkeypatch.setattr(dl.shutil, "disk_usage", lambda p: type("U", (), {"free": 5_000_000})())
    with pytest.raises(RuntimeError, match="disk space"):
        dl.download_mix(mix, str(tmp_path / "raw"), gb=1)
    assert not glob.glob(str(tmp_path / "raw" / "web" / "part-*"))


def test_other_sources_are_carried_over_unchanged(tmp_path):
    (tmp_path / "local.jsonl").write_text(json.dumps({"text": "a local document"}) + "\n")
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 300),
                               hub_source(tmp_path, "later", 300),
                               {"name": "local", "files": [str(tmp_path / "local.jsonl")]},
                               {"name": "identity", "generator": "identity", "count": 3},
                               hub_source(tmp_path, "off", 300, weight=0)])
    new = {s.name: s for s in load_mix(dl.download_mix(mix, str(tmp_path / "raw"), gb=0.0001, only=["web"]))}
    assert new["web"].files and new["later"].hf_dataset == "json"  # not downloaded: still streamed
    assert new["local"].files == [str(tmp_path / "local.jsonl")] and new["identity"].generator == "identity"
    assert "off" not in new


def test_chat_records_keep_what_chat_training_reads(tmp_path):
    d = tmp_path / "hub-chat"
    d.mkdir()
    msgs = [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}]
    (d / "a.jsonl").write_text("".join(json.dumps({"messages": msgs, "source": "x", "n": i}) + "\n" for i in range(20)))
    mix = write_mix(tmp_path, [{"name": "chat", "hf_dataset": "json", "hf_data_dir": str(d), "format": "messages"}])
    dl.download_mix(mix, str(tmp_path / "raw"), gb=0)
    assert downloaded(str(tmp_path / "raw"), "chat") == [{"messages": msgs}] * 20


def test_prepare_reads_the_downloaded_mix(tmp_path):
    tok = make_tokenizer(tmp_path)
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 400, val_tokens=500)])
    new_mix = dl.download_mix(mix, str(tmp_path / "raw"), gb=0)
    prepare_pretrain(new_mix, tok, str(tmp_path / "pre"), workers=2)
    m = json.load(open(tmp_path / "pre" / "web" / "manifest.json"))
    assert m["docs"] == 400


def test_a_dataset_that_cannot_be_opened_names_the_source(tmp_path):
    (tmp_path / "empty").mkdir()
    mix = write_mix(tmp_path, [{"name": "web", "hf_dataset": "json", "hf_data_dir": str(tmp_path / "empty")}])
    with pytest.raises(RuntimeError, match="'web'.*hf auth login"):
        dl.download_mix(mix, str(tmp_path / "raw"), gb=0.001)


def test_a_write_that_fails_keeps_every_record_before_it(tmp_path, monkeypatch):
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 3000)])
    dl.download_mix(mix, str(tmp_path / "whole"), gb=0.0003, part_mb=0.02)

    real_write, calls = dl._Part.write, []

    def disk_full_at_the_500th_record(self, line):
        calls.append(1)
        if len(calls) == 500:
            raise OSError(28, "No space left on device")
        real_write(self, line)

    monkeypatch.setattr(dl._Part, "write", disk_full_at_the_500th_record)
    with pytest.raises(OSError):
        dl.download_mix(mix, str(tmp_path / "cut"), gb=0.0003, part_mb=0.02)
    monkeypatch.setattr(dl._Part, "write", real_write)
    dl.download_mix(mix, str(tmp_path / "cut"), gb=0.0003, part_mb=0.02)
    assert downloaded(str(tmp_path / "cut"), "web") == downloaded(str(tmp_path / "whole"), "web")


def test_a_resumed_download_that_cannot_open_the_dataset_still_explains_why(tmp_path, monkeypatch):
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 3000)])
    out = str(tmp_path / "raw")
    dl.download_mix(mix, out, gb=0.0001, part_mb=0.02)

    def gated(spec, *a, **k):
        raise ConnectionError("401 Client Error: this dataset is gated")

    monkeypatch.setattr(dl, "iter_records", gated)
    with pytest.raises(RuntimeError, match="'web'.*hf auth login"):
        dl.download_mix(mix, out, gb=0.0003, part_mb=0.02)


def test_complete_sources_need_no_more_disk_space(tmp_path, monkeypatch):
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 200)])
    out = str(tmp_path / "raw")
    dl.download_mix(mix, out, gb=1)  # the whole small dataset is far less than 1 GB
    monkeypatch.setattr(dl.shutil, "disk_usage", lambda p: type("U", (), {"free": 5_000_000})())
    dl.download_mix(mix, out, gb=1)  # nothing left to fetch, so a full disk does not matter


def test_a_file_that_fails_to_save_is_downloaded_again(tmp_path, monkeypatch):
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 3000)])
    dl.download_mix(mix, str(tmp_path / "whole"), gb=0.0003, part_mb=0.02)

    real_publish, calls = dl._Part.publish, []

    def disk_full_on_the_third_file(self):
        calls.append(1)
        if len(calls) == 3:
            self.discard()
            raise OSError(28, "No space left on device")
        return real_publish(self)

    monkeypatch.setattr(dl._Part, "publish", disk_full_on_the_third_file)
    with pytest.raises(OSError):
        dl.download_mix(mix, str(tmp_path / "cut"), gb=0.0003, part_mb=0.02)
    monkeypatch.setattr(dl._Part, "publish", real_publish)
    assert len(glob.glob(str(tmp_path / "cut" / "web" / "part-*.jsonl"))) == 2
    dl.download_mix(mix, str(tmp_path / "cut"), gb=0.0003, part_mb=0.02)
    assert downloaded(str(tmp_path / "cut"), "web") == downloaded(str(tmp_path / "whole"), "web")


def test_a_source_that_cannot_be_opened_stops_the_download_before_anything_is_fetched(tmp_path):
    (tmp_path / "empty").mkdir()
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 300),
                               {"name": "code", "hf_dataset": "json", "hf_data_dir": str(tmp_path / "empty")}])
    with pytest.raises(RuntimeError, match="'code'.*hf auth login"):
        dl.download_mix(mix, str(tmp_path / "raw"), gb=0.0001, part_mb=0.02)
    assert not glob.glob(str(tmp_path / "raw" / "web" / "part-*"))  # found out before the first source, not after


def test_a_field_name_the_records_lack_is_reported_at_once(tmp_path):
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 300, text_field="body")])
    with pytest.raises(RuntimeError, match="'web'.*no field 'body'.*'text'"):
        dl.download_mix(mix, str(tmp_path / "raw"), gb=0.0001, part_mb=0.02)


def test_a_download_that_stops_at_its_budget_closes_its_stream(tmp_path, monkeypatch):
    streams = spy_on_streams(monkeypatch, dl)
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 3000)])
    dl.download_mix(mix, str(tmp_path / "raw"), gb=0.0001, part_mb=0.02)
    assert len(streams) == 2 and all(closed for _, closed in streams)  # the check, then the download


@pytest.mark.parametrize("error, hint, not_hint", [
    (ConnectionError("Server Disconnected"), "internet connection", "hf auth login"),
    (TimeoutError("timed out"), "internet connection", "hf auth login"),
    (FileNotFoundError("Dataset 'x' is a gated dataset on the Hub. You must be authenticated"), "hf auth login",
     "internet connection"),
])
def test_a_source_that_cannot_be_opened_gets_the_hint_that_fits(tmp_path, monkeypatch, error, hint, not_hint):
    def fail(*a, **k):
        raise error

    monkeypatch.setattr(dl, "iter_records", fail)
    mix = write_mix(tmp_path, [hub_source(tmp_path, "web", 300)])
    with pytest.raises(RuntimeError) as e:
        dl.download_mix(mix, str(tmp_path / "raw"), gb=0.0001, part_mb=0.02)
    assert "'web'" in str(e.value) and hint in str(e.value) and not_hint not in str(e.value)
