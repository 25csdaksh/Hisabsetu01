package com.hisabsetu.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PushAvailability")
public class PushAvailabilityPlugin extends Plugin {

    @PluginMethod
    public void isConfigured(PluginCall call) {
        int resId = getContext()
            .getResources()
            .getIdentifier("google_app_id", "string", getContext().getPackageName());
        JSObject ret = new JSObject();
        ret.put("configured", resId != 0);
        call.resolve(ret);
    }
}
