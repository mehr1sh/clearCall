package `in`.clearcall.app

import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // Local plugins must be registered before the bridge is created.
        registerPlugin(ClearCallSpeechPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}
