// What Tripboard adds to its own builds, where a value in keel.config.json
// won't do: keel's build tools ask here (tools/app-config.js says for what).
//
// Android, Share → Tripboard: an intent filter on MainActivity for text
// another app shares (Google Maps sends a place's name, address and link),
// and a MainActivity that turns that SEND into a VIEW of
// tripboard-share:?text=… so Capacitor's App plugin hands it to the page
// (appUrlOpen; views/importing.js, takeShares). No plugin and no permission: only
// text, never files.
const fs = require("fs");
const path = require("path");

const SHARE_FILTER = `<intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>`;

// Android's Share hands the app a SEND intent; Capacitor's App plugin only
// passes on a VIEW with an address. So a SEND becomes one, before the bridge
// reads it (onCreate) or the plugins see it (onNewIntent). Opened again from
// Recents, Android repeats the old intent: that one is dropped, not re-added.
function mainActivity(pkg) {
  return `package ${pkg};

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        asView(getIntent(), savedInstanceState != null);
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        asView(intent, false);
        super.onNewIntent(intent);
    }

    private static void asView(Intent intent, boolean again) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        String title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (again || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0 || (text == null && title == null)) {
            intent.setAction(Intent.ACTION_MAIN);
            return;
        }
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("tripboard-share://in?text=" + Uri.encode(text == null ? "" : text)
            + "&title=" + Uri.encode(title == null ? "" : title)));
    }
}
`;
}

// The phone and desktop apps have no service worker to add someone's own
// sharing servers to connect-src (sw.js does it for the web app), so their
// copy carries the policy for src/csp.js to write with those servers in it,
// as the first script, and keeps its own with "https:" added to connect-src
// in case that script never ran. Both policies apply, so connect-src is
// csp.js's list.
function bundledIndexHtml(html) {
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html);
  if (!m || !/connect-src 'self'/.test(m[1])) throw new Error("couldn't find index.html's CSP and its connect-src 'self' for the app's copy");
  const wide = m[1].replace(/(connect-src [^;]*)/, "$1 https:");
  return html.replace(m[0], '<meta http-equiv="Content-Security-Policy" content="' + wide + '">\n' +
    '  <meta name="tripboard-csp" content="' + m[1] + '">\n  <script src="src/csp.js"></script>');
}

module.exports = {
  page: bundledIndexHtml,
  android: {
    entries: [{ inside: "activity", xml: SHARE_FILTER }],
    after(main, { appId }) {
      const activity = path.join(main, "java", ...appId.split("."), "MainActivity.java");
      if (!fs.existsSync(activity)) throw new Error("no " + activity + ": did `npx cap add android` run?");
      fs.writeFileSync(activity, mainActivity(appId));
      console.log("android: MainActivity takes Share");
    },
  },
  bundledIndexHtml,
  mainActivity,
};
