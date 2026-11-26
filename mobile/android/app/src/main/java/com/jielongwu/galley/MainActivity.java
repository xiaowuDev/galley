package com.jielongwu.galley;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView reader = getBridge().getWebView();
                if (reader.canGoBack()) {
                    reader.goBack();
                } else {
                    finish();
                }
            }
        });
    }
}
