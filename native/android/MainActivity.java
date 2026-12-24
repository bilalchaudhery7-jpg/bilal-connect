package com.bilalconnect.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createBilalConnectNotificationChannels();
    }

    private void createBilalConnectNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;

        AudioAttributes callAudio = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        Uri callTone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        NotificationChannel calls = new NotificationChannel(
            "bc_incoming_calls",
            "Incoming calls",
            NotificationManager.IMPORTANCE_HIGH
        );
        calls.setDescription("Rings for incoming Bilal Connect voice and video calls");
        calls.setSound(callTone, callAudio);
        calls.enableVibration(true);
        calls.setVibrationPattern(new long[]{0, 900, 450, 900, 450, 900});
        calls.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(calls);

        AudioAttributes messageAudio = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        Uri messageTone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        NotificationChannel messages = new NotificationChannel(
            "bc_messages",
            "Messages",
            NotificationManager.IMPORTANCE_HIGH
        );
        messages.setDescription("Alerts for new Bilal Connect messages");
        messages.setSound(messageTone, messageAudio);
        messages.enableVibration(true);
        messages.setVibrationPattern(new long[]{0, 250, 150, 250});
        manager.createNotificationChannel(messages);
    }
}
