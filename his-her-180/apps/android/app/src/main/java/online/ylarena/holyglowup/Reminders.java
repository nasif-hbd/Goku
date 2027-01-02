package online.ylarena.holyglowup;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.webkit.CookieManager;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reminders to drink water. The device gives them itself, also without a connection and while the app is closed, so the
 * site's clock isn't needed for them. They follow the same plan as the site's own, see src/reminders.js:
 *
 *   { who, times: [minutes since midnight in Bangladesh], pauses: [[from, to or null]], days: [from, to] }
 *
 * where from and to are moments. In a pause nothing comes. A glass can be written down on the days of the plan.
 */
public final class Reminders extends BroadcastReceiver {
  private static final String DUE = "due";
  private static final String DRINK = "drink";
  private static final String CHANNEL = "water";
  private static final int ONE = 1;
  private static final long MINUTE = 60_000;
  private static final long LATE = 30 * MINUTE; // one that is later than that doesn't come any more

  // What is kept

  private static SharedPreferences kept(Context context) {
    return context.getSharedPreferences("reminders", Context.MODE_PRIVATE);
  }

  private static NotificationManager notes(Context context) {
    NotificationManager notes = context.getSystemService(NotificationManager.class);
    NotificationChannel channel = new NotificationChannel(CHANNEL, context.getString(R.string.channel), NotificationManager.IMPORTANCE_DEFAULT);
    channel.setDescription(context.getString(R.string.channel_more));
    notes.createNotificationChannel(channel);
    return notes;
  }

  static boolean allowed(Context context) {
    NotificationManager notes = notes(context);
    return notes.areNotificationsEnabled() && notes.getNotificationChannel(CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE;
  }

  static String stand(Context context, String who) {
    if (!who.equals(kept(context).getString("who", null))) return "off";
    return allowed(context) ? "on" : "blocked";
  }

  static void start(Context context, String plan) {
    try {
      JSONObject made = new JSONObject(plan);
      kept(context).edit().putString("who", made.getString("who")).putString("plan", plan).apply();
      long next = nextAfter(made, System.currentTimeMillis());
      show(context, "Reminders are on", "This is what they look like." + (next == 0 ? "" : " The next one is at " + clock(next) + "."), null);
      plan(context);
    } catch (JSONException broken) {
      throw new IllegalArgumentException(broken);
    }
  }

  static void change(Context context, String plan) {
    SharedPreferences kept = kept(context);
    if (!kept.contains("who") || plan.equals(kept.getString("plan", ""))) return;
    kept.edit().putString("plan", plan).apply();
    plan(context);
  }

  static void stop(Context context) {
    kept(context).edit().clear().apply();
    notes(context).cancel(ONE);
    plan(context);
  }

  // When

  /** The first moment after `now` at which one is due, or 0. */
  static long nextAfter(JSONObject plan, long now) throws JSONException {
    JSONArray times = plan.getJSONArray("times");
    JSONArray pauses = plan.getJSONArray("pauses");
    Calendar day = Calendar.getInstance(TimeZone.getTimeZone("Asia/Dhaka"));
    day.setTimeInMillis(now);
    day.set(Calendar.HOUR_OF_DAY, 0);
    day.set(Calendar.MINUTE, 0);
    day.set(Calendar.SECOND, 0);
    day.set(Calendar.MILLISECOND, 0);
    long midnight = day.getTimeInMillis();
    for (int days = -1; days < 400; days++) {
      long first = 0;
      for (int i = 0; i < times.length(); i++) {
        long at = midnight + (days * 1440L + times.getInt(i)) * MINUTE;
        if (at > now && (first == 0 || at < first) && !isIn(pauses, at)) first = at;
      }
      if (first != 0) return first;
    }
    return 0;
  }

  private static boolean isIn(JSONArray pauses, long at) throws JSONException {
    for (int i = 0; i < pauses.length(); i++) {
      JSONArray pause = pauses.getJSONArray(i);
      if (at >= pause.getLong(0) && (pause.isNull(1) || at < pause.getLong(1))) return true;
    }
    return false;
  }

  /** "9:30", on the clock the site goes by. */
  private static String clock(long at) {
    Calendar time = Calendar.getInstance(TimeZone.getTimeZone("Asia/Dhaka"));
    time.setTimeInMillis(at);
    return String.format(Locale.ROOT, "%d:%02d", time.get(Calendar.HOUR_OF_DAY), time.get(Calendar.MINUTE));
  }

  private static PendingIntent intent(Context context, String action, Intent intent) {
    return PendingIntent.getBroadcast(context, 0, intent.setClass(context, Reminders.class).setAction(action),
        PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }

  /** Asks Android to wake this up for the next one, in place of what it was asked before. */
  static void plan(Context context) {
    AlarmManager alarms = context.getSystemService(AlarmManager.class);
    PendingIntent due = intent(context, DUE, new Intent());
    alarms.cancel(due);
    try {
      String plan = kept(context).getString("plan", "");
      if (plan.isEmpty()) return;
      long next = nextAfter(new JSONObject(plan), System.currentTimeMillis());
      if (next == 0) return;
      kept(context).edit().putLong("next", next).apply();
      if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, due);
      else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, due);
    } catch (JSONException broken) {
      kept(context).edit().remove("plan").apply();
    }
  }

  @Override
  public void onReceive(Context context, Intent intent) {
    boolean drink = DRINK.equals(intent.getAction());
    if (!drink && !DUE.equals(intent.getAction())) {
      plan(context);
      return;
    }
    PendingResult result = goAsync(); // the site is asked, which takes a moment
    new Thread(() -> {
      try {
        if (drink) drink(context, intent.getStringExtra("who"), intent.getStringExtra("id"));
        else {
          long at = kept(context).getLong("next", 0);
          plan(context); // first, so that the next one comes whatever happens now
          if (renew(context)) due(context, at);
        }
      } finally {
        result.finish();
      }
    }).start();
  }

  /**
   * Hears from the site whether anything has changed on another device: the times, or a pause. Without a connection it goes
   * on as before. False if this login has ended or somebody else has logged in: then the reminders end too.
   */
  private static boolean renew(Context context) {
    String who = kept(context).getString("who", null);
    if (who == null) return false;
    Answer answer = ask("/api/reminders/plan", new JSONObject());
    try {
      if (answer.status == 401 || (answer.status == 200 && !who.equals(new JSONObject(answer.text).getString("who")))) {
        stop(context);
        return false;
      }
      if (answer.status == 200) change(context, answer.text);
    } catch (JSONException broken) {
      // It goes on as before.
    }
    return true;
  }

  private static void due(Context context, long at) {
    long now = System.currentTimeMillis();
    try {
      JSONObject plan = new JSONObject(kept(context).getString("plan", "{}"));
      if (!plan.has("times") || now < at || now - at > LATE || isIn(plan.getJSONArray("pauses"), now)) return;
      JSONArray days = plan.getJSONArray("days");
      boolean counts = now >= days.getLong(0) && now < days.getLong(1);
      long next = nextAfter(plan, now);
      boolean last = next == 0 || next - at > lastGap(plan);
      show(context, "Time for a glass of water", last ? "That’s the last one for today." : "The next one is at " + clock(next) + ".",
          counts ? plan.getString("who") : null);
    } catch (JSONException broken) {
      // plan() clears it away.
    }
  }

  /** The longest wait between two of one day. After a longer one, the next belongs to another day. */
  private static long lastGap(JSONObject plan) throws JSONException {
    JSONArray times = plan.getJSONArray("times");
    long gap = 0;
    for (int i = 1; i < times.length(); i++) gap = Math.max(gap, times.getLong(i) - times.getLong(i - 1));
    return gap * MINUTE;
  }

  // What comes

  private static void show(Context context, String title, String text, String who) {
    Intent water = new Intent(context, MainActivity.class).putExtra(MainActivity.PATH, "/water").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    Notification.Builder note = new Notification.Builder(context, CHANNEL)
        .setSmallIcon(R.drawable.reminder)
        .setColor(0xff2f6fe0)
        .setContentTitle(title)
        .setContentText(text)
        .setCategory(Notification.CATEGORY_REMINDER)
        .setAutoCancel(true)
        .setContentIntent(PendingIntent.getActivity(context, 0, water, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
    if (who != null) {
      // The glass has a name of its own, so it counts once.
      Intent drink = new Intent().putExtra("who", who).putExtra("id", UUID.randomUUID().toString().replace("-", "").substring(0, 20));
      note.addAction(new Notification.Action.Builder(null, "I drank a glass", intent(context, DRINK, drink)).build());
    }
    notes(context).notify(ONE, note.build());
  }

  /** Writes a glass down on the site. */
  private static void drink(Context context, String who, String id) {
    int status = 0;
    try {
      status = ask("/api/water", new JSONObject().put("who", who).put("id", id).put("on", true)).status;
    } catch (JSONException never) {
      // Three plain values.
    }
    if (status == 200) {
      notes(context).cancel(ONE);
      MainActivity.drunk();
    } else show(context, "Not written down", "Tap here to open the app and add the glass there.", null);
  }

  // Talking to the site, with the login that the app has

  /** Status 0 means that nothing came back. */
  private static final class Answer {
    int status;
    String text = "";
  }

  private static Answer ask(String path, JSONObject body) {
    Answer answer = new Answer();
    HttpURLConnection to = null;
    try {
      String login = CookieManager.getInstance().getCookie(BuildConfig.SITE);
      to = (HttpURLConnection) new URL(BuildConfig.SITE + path).openConnection();
      to.setConnectTimeout(4000);
      to.setReadTimeout(4000);
      to.setInstanceFollowRedirects(false);
      to.setRequestMethod("POST");
      to.setDoOutput(true);
      to.setRequestProperty("Content-Type", "application/json");
      to.setRequestProperty("Origin", BuildConfig.SITE);
      if (login != null) to.setRequestProperty("Cookie", login);
      try (OutputStream out = to.getOutputStream()) {
        out.write(body.toString().getBytes(StandardCharsets.UTF_8));
      }
      int status = to.getResponseCode();
      if (status == 200) {
        try (InputStream in = to.getInputStream()) {
          answer.text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
      }
      answer.status = status;
    } catch (Exception notThere) {
      answer.status = 0;
    } finally {
      if (to != null) to.disconnect();
    }
    return answer;
  }
}
