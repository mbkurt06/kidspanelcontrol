package app.orbit.service

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.telecom.CallRedirectionService
import android.telecom.PhoneAccountHandle
import android.widget.Toast
import app.orbit.data.Calls

/** Giden aramalar: listede olmayan numara aranamaz (acil numaralar her zaman açık) */
@androidx.annotation.RequiresApi(29)
class OrbitCallRedirection : CallRedirectionService() {
    override fun onPlaceCall(handle: Uri, initialPhoneAccount: PhoneAccountHandle, allowInteractiveResponse: Boolean) {
        val number = handle.schemeSpecificPart
        val allow = runCatching { Calls.allowOutgoing(this, number) }.getOrDefault(true)
        if (allow) { placeCallUnmodified(); return }
        cancelCall()
        runCatching { Calls.record("out", number, "blocked") }
        Handler(Looper.getMainLooper()).post {
            Toast.makeText(applicationContext, "📵 Bu numarayı arayamazsın. İzinli kişileri ebeveynin belirliyor.", Toast.LENGTH_LONG).show()
        }
    }
}
