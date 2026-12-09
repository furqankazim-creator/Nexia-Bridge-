import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { WEB_APP_HTML } from './mobile/webAppHtml';
import { parsePhoneRequest, type PhoneRequest } from './src/utils/phoneBridge';

const BG = '#FBF7F2';
const INK = '#1F1B3A';
const SLOW_AFTER_MS = 12000;

export default function App() {
  // react-native-webview has no browser implementation, so the web target embeds the app in an iframe.
  if (Platform.OS === 'web') {
    return (
      <iframe
        title="Nexia Bridge"
        srcDoc={WEB_APP_HTML}
        style={{ border: 0, width: '100%', height: '100vh', display: 'block', background: BG }}
        allow="microphone; camera"
      />
    );
  }
  return <NativeShell />;
}

/** The page cannot print or download inside a web view, so it asks the app: make the file, then open the share sheet. */
async function handlePhoneRequest(req: PhoneRequest) {
  try {
    let uri: string;
    let mimeType: string;
    let UTI: string;
    if (req.type === 'print') {
      uri = (await Print.printToFileAsync({ html: req.html })).uri;
      mimeType = 'application/pdf';
      UTI = 'com.adobe.pdf';
    } else {
      const file = new File(Paths.cache, req.name.replace(/[^\w.-]+/g, '_'));
      file.create({ overwrite: true });
      file.write('\uFEFF' + req.text);
      uri = file.uri;
      mimeType = req.mime;
      UTI = req.mime === 'text/csv' ? 'public.comma-separated-values-text' : 'public.plain-text';
    }
    if (!(await Sharing.isAvailableAsync())) {
      Alert.alert('Saved', 'The file was made, but this device cannot share it.');
      return;
    }
    await Sharing.shareAsync(uri, { mimeType, UTI, dialogTitle: req.name });
  } catch (e) {
    Alert.alert('Could not make the file', e instanceof Error ? e.message : 'Try again.');
  }
}

function NativeShell() {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0); // bump to remount the WebView

  useEffect(() => {
    if (ready) return;
    const id = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(id);
  }, [ready, attempt]);

  const retry = () => {
    setFailed(null);
    setSlow(false);
    setReady(false);
    setAttempt((n) => n + 1);
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
        <StatusBar style="dark" />
        <WebView
          key={attempt}
          style={styles.web}
          originWhitelist={['*']}
          source={{ html: WEB_APP_HTML, baseUrl: 'http://nexia-bridge.local/' }}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          mixedContentMode="always"
          bounces={false}
          overScrollMode="never"
          setSupportMultipleWindows={false}
          allowsBackForwardNavigationGestures={false}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          onMessage={(e) => {
            const data = e.nativeEvent.data;
            if (data === 'ready') { setReady(true); return; }
            const req = parsePhoneRequest(data);
            if (req) void handlePhoneRequest(req);
          }}
          onLoadEnd={() => setTimeout(() => setReady(true), 1500)} // safety net if the ready message is missed
          onError={(e) => setFailed(e.nativeEvent.description || 'The app could not load.')}
          onHttpError={(e) => setFailed(`HTTP ${e.nativeEvent.statusCode}`)}
          onRenderProcessGone={() => setFailed('The web view stopped. Tap retry.')}
          onContentProcessDidTerminate={() => setFailed('The web view stopped. Tap retry.')}
        />

        {!ready && (
          <View style={styles.overlay} pointerEvents="box-none">
            {failed ? (
              <View style={styles.panel}>
                <Text style={styles.title}>Couldn't open the app</Text>
                <Text style={styles.body}>{failed}</Text>
                <Pressable style={styles.btn} onPress={retry} accessibilityRole="button">
                  <Text style={styles.btnText}>Retry</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.panel}>
                <ActivityIndicator size="large" color="#0F766E" />
                <Text style={styles.title}>Opening Nexia Bridge…</Text>
                {slow && (
                  <>
                    <Text style={styles.body}>This is taking longer than usual.</Text>
                    <Pressable style={styles.btn} onPress={retry} accessibilityRole="button">
                      <Text style={styles.btnText}>Reload</Text>
                    </Pressable>
                  </>
                )}
              </View>
            )}
          </View>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  web: { flex: 1, backgroundColor: BG },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: BG, alignItems: 'center', justifyContent: 'center', padding: 24 },
  panel: { alignItems: 'center', gap: 12 },
  title: { color: INK, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  body: { color: '#6B6785', fontSize: 14, textAlign: 'center' },
  btn: { marginTop: 4, backgroundColor: '#0F766E', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 14 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
