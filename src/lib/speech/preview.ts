/** Text for the speech preview (SpeechPreview.tsx). */

/** Short sentence spoken by the test button, per language (spoken content, not UI chrome). */
export const PREVIEW_SENTENCE: Record<string, string> = {
  en: 'This is how ClearCall will read warnings to you.',
  hi: 'क्लियरकॉल आपको चेतावनी इसी तरह पढ़कर सुनाएगा।',
  ta: 'கிளியர்கால் எச்சரிக்கைகளை இப்படித்தான் படித்துக் காட்டும்.',
  te: 'క్లియర్‌కాల్ హెచ్చరికలను ఇలాగే చదివి వినిపిస్తుంది.',
  bn: 'ক্লিয়ারকল আপনাকে এভাবেই সতর্কবার্তা পড়ে শোনাবে।',
  mr: 'क्लिअरकॉल तुम्हाला इशारे असेच वाचून दाखवेल.',
  kn: 'ಕ್ಲಿಯರ್‌ಕಾಲ್ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಹೀಗೆ ಓದಿ ಹೇಳುತ್ತದೆ.',
  ml: 'ക്ലിയർകോൾ മുന്നറിയിപ്പുകൾ ഇങ്ങനെയാണ് വായിച്ചു കേൾപ്പിക്കുക.',
}

export interface SpeechPreviewLabels {
  loading: string
  available: string
  fallback: string
  unavailable: string
  unsupported: string
  test: string
  testing: string
  testOk: string
  testFailed: string
  testBlocked: string
}

/** English defaults; the screen should pass localised labels (see integration notes). */
export const SPEECH_PREVIEW_EN: SpeechPreviewLabels = {
  loading: 'Loading voices…',
  available: 'Voice available',
  fallback: 'Using fallback voice',
  unavailable: 'Voice not installed. Warnings will be shown as text only.',
  unsupported: 'Spoken warnings are not supported in this browser. Warnings will be shown as text only.',
  test: 'Test voice',
  testing: 'Speaking…',
  testOk: 'Test finished. Did you hear it?',
  testFailed: 'Speech test failed',
  testBlocked: 'Speech did not start. Tap Test voice again.',
}

