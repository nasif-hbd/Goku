// his & her 180 as a program for Windows. It opens the site in a window of its own, without tabs or an address bar.
//
// The window is Edge's, which every Windows 10 and 11 has, or else Chrome's. So the program is small, always shows the
// site as it is now, and reminders come as they do in the browser. It keeps nothing and changes nothing on the PC.

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <shlwapi.h>
#include <wchar.h>

#define SITE L"https://180.ylarena.online/today"
#define LONG_PATH 1024

static const wchar_t *const BROWSERS[] = { L"msedge.exe", L"chrome.exe" };
static const wchar_t *const USUAL_PLACES[] = {
  L"%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe",
  L"%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe",
  L"%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe",
  L"%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe",
  L"%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe",
};

static BOOL is_file(const wchar_t *path) {
  DWORD what = GetFileAttributesW(path);
  return what != INVALID_FILE_ATTRIBUTES && !(what & FILE_ATTRIBUTE_DIRECTORY);
}

/** Where Windows itself has written down that a program is. */
static BOOL find_registered(const wchar_t *name, wchar_t *path) {
  const HKEY roots[] = { HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE };
  wchar_t key[128];
  swprintf(key, 128, L"Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\%ls", name);
  for (int i = 0; i < 2; i++) {
    DWORD size = LONG_PATH * sizeof(wchar_t);
    if (RegGetValueW(roots[i], key, NULL, RRF_RT_REG_SZ, NULL, path, &size) != ERROR_SUCCESS) continue;
    PathUnquoteSpacesW(path);
    if (is_file(path)) return TRUE;
  }
  return FALSE;
}

static BOOL open_as_app(const wchar_t *browser) {
  wchar_t command[LONG_PATH + 128];
  swprintf(command, LONG_PATH + 128, L"\"%ls\" --app=" SITE, browser);
  STARTUPINFOW how = { .cb = sizeof how };
  PROCESS_INFORMATION started;
  AllowSetForegroundWindow(ASFW_ANY); // so that the window comes to the front
  if (!CreateProcessW(browser, command, NULL, NULL, FALSE, 0, NULL, NULL, &how, &started)) return FALSE;
  CloseHandle(started.hThread);
  CloseHandle(started.hProcess);
  return TRUE;
}

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE before, PWSTR arguments, int show) {
  wchar_t path[LONG_PATH];
  for (size_t i = 0; i < ARRAYSIZE(BROWSERS); i++) {
    if (find_registered(BROWSERS[i], path) && open_as_app(path)) return 0;
  }
  for (size_t i = 0; i < ARRAYSIZE(USUAL_PLACES); i++) {
    DWORD length = ExpandEnvironmentStringsW(USUAL_PLACES[i], path, LONG_PATH);
    if (length && length <= LONG_PATH && is_file(path) && open_as_app(path)) return 0;
  }
  // Neither is there: whatever opens websites on this PC, with its tabs.
  if ((INT_PTR)ShellExecuteW(NULL, L"open", SITE, NULL, NULL, SW_SHOWNORMAL) > 32) return 0;
  MessageBoxW(NULL, L"This PC has no browser that opens. Install Microsoft Edge or Google Chrome, then start this again.",
    L"his & her 180", MB_ICONINFORMATION);
  return 1;
}
