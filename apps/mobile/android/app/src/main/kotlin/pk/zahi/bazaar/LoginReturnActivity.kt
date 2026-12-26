package pk.zahi.bazaar

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/** The browser comes back here after "Continue with Google" (zahibazaar://login?code=...). Keeps the code for the app and brings the open app to the front, as its icon would. */
class LoginReturnActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val c = intent?.data?.getQueryParameter("code")
        if (c != null && Regex("[A-Za-z0-9_-]{20,128}").matches(c)) code = c
        packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        finish()
    }
    companion object { @Volatile var code: String? = null }
}
