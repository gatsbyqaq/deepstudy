function englishVoices() {
  if (!window.speechSynthesis) return [];
  return window.speechSynthesis.getVoices().filter((voice) => {
    const lang = (voice.lang || "").toLowerCase();
    return lang.startsWith("en");
  });
}

function localEnglishVoice() {
  return (
    englishVoices().find((voice) => voice.localService && !/google/i.test(voice.name)) ||
    null
  );
}

export function pronunciationAvailability() {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const langs = voices.map((voice) => (voice.lang || "").toLowerCase());
  const english = langs.filter((lang) => lang.startsWith("en"));
  return {
    loaded: voices.length > 0,
    us: english.length === 0 || english.some((lang) => lang === "en" || lang.startsWith("en-us")),
    gb: english.some((lang) => lang.startsWith("en-gb")),
  };
}

export function speak(text, lang = "en-US") {
  return new Promise((resolve) => {
    if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") {
      resolve("这台浏览器没有语音合成。");
      return;
    }
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      const voice = localEnglishVoice();
      if (!voice) {
        const googleOnly = englishVoices().some((item) => /google/i.test(item.name));
        resolve(
          googleOnly
            ? "只有 Google 在线语音。大陆网络下不可用，也没有把单词发出去。"
            : "没有本地英语语音。可在系统里安装英语语音后再试。"
        );
        return;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang || voice.lang || "en-US";
      utterance.voice = voice;
      utterance.onend = () => resolve("已用本机语音读完。");
      utterance.onerror = () => resolve("本机语音没有读出来。");
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    };
    if (window.speechSynthesis.getVoices().length === 0) {
      window.speechSynthesis.addEventListener("voiceschanged", start, { once: true });
      window.speechSynthesis.getVoices();
      window.setTimeout(start, 400);
      return;
    }
    start();
  });
}
