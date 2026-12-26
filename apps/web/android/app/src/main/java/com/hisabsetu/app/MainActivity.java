package com.hisabsetu.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PushAvailabilityPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
