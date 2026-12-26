package pk.zahi.bazaar

import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "zahi/login").setMethodCallHandler { call, result ->
            if (call.method == "take") { val code = LoginReturnActivity.code; LoginReturnActivity.code = null; result.success(code) } else result.notImplemented()
        }
    }
}
