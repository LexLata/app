package org.lexlata

import android.content.pm.ActivityInfo
import android.os.Bundle
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  internal val geraeteklasse by lazy { liesGeraeteklasse(this) }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Dieselbe Geräteklasse wird vom Tauri-Plugin an die App-Hülle gemeldet.
    requestedOrientation = if (geraeteklasse == Geraeteklasse.TABLET) {
      ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR
    } else {
      ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
    }
  }
}
