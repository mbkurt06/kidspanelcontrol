package app.orbit.service

import android.os.Build
import android.telecom.Call
import android.telecom.CallScreeningService
import android.util.Log
import app.orbit.data.Calls

/** Gelen aramalar: listede olmayan numara çalmadan reddedilir (panel: Aramalar → Gelen aramalar) */
class OrbitCallScreening : CallScreeningService() {
    override fun onScreenCall(details: Call.Details) {
        val incoming = Build.VERSION.SDK_INT < 29 || details.callDirection == Call.Details.DIRECTION_INCOMING
        val number = details.handle?.schemeSpecificPart
        val allow = !incoming || runCatching { Calls.allowIncoming(number) }.getOrDefault(true)
        val r = CallResponse.Builder()
        if (!allow) {
            r.setDisallowCall(true).setRejectCall(true).setSkipCallLog(true).setSkipNotification(true)
            Log.i("OrbitCalls", "gelen arama engellendi")
            runCatching { Calls.record("in", number, "blocked") }
        }
        respondToCall(details, r.build())
    }
}
