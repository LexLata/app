# Proguard-Regeln, die die App beim Release-Build übernimmt.
# Tauri lädt das Plugin über den Klassennamen und ruft seine Befehle per Reflection auf.
-keep class org.lexlata.landesrecht.LandesrechtPlugin {
    public <init>(android.app.Activity);
    @app.tauri.annotation.Command <methods>;
}
