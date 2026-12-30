// ==================== UI LANGUAGE (i18n) ====================
const UI_STRINGS = {
    en: {
        headerTitle: 'Meeting Notes AI',
        tabTranscript: 'Transcript', tabSummary: 'Summary', tabActions: 'Action Items',
        labelSpeakingLang: 'Speaking Language', labelTranslateTo: 'Translate To',
        btnSaveClaude: 'Keep in Claude Project', btnSaveMiTAC: 'Keep in MiTAC GPT',
        libTitle: 'AI Library', libHelp: 'Writes every meeting into a folder you choose, one Markdown file per month. Point a Copilot Notebook at this OneDrive folder to ask across all meetings (free Copilot Chat reads up to 50 files, about 4 years of months).',
        libArchiveHint: 'Meetings removed by auto-cleanup stay in the files. A meeting you delete from History is taken out.',
        libChooseFolder: 'Choose folder…', libChangeFolder: 'Change folder…', libRebuildBtn: 'Rebuild all months', libNoFolderYet: 'No folder yet',
        libPaused: 'AI Library paused: Chrome needs your OK again. Click "AI Library paused" at the top.', libChip: 'AI Library paused: click to reconnect',
        libLastWritten: 'Last written {time} · {file}', libWriteFailed: 'Could not write the file ({reason}). Trying again shortly.',
        libRebuilt: 'AI Library written.', libNothing: 'No meetings to write yet.', libNoFolder: 'Choose a folder first.', libChooseFailed: 'AI Library:',
        askAiTitle: 'Ask AI About This Meeting', btnAskClaude: 'Ask Claude', btnAskMiTAC: 'Ask MiTAC GPT', btnAskCopilot: 'Ask Copilot',
        tabActionsShort: 'Actions', tabNotesShort: 'Notes', btnAskClaudeShort: 'Claude', btnAskMiTACShort: 'MiTAC GPT', btnAskCopilotShort: 'Copilot',
        btnAskMore: '⋯ More', btnAskHint: 'More info',
        askAiHint: 'Ask: one quick question.', askAiHintMore: ' Copies the whole meeting and opens a new chat; press Ctrl+V, then ask. Keep: saves the meeting as a file to add to your Claude Project or MiTAC GPT, so you can ask across many meetings later. Links: Settings → Ask AI links.',
        askAiCopied: 'Copied. Paste it into {ai} (Ctrl+V) and ask your question.',
        askAiCopiedShort: 'Copied a shortened version (too long for {ai}). Paste it (Ctrl+V) and ask; use Ask Claude or Ask MiTAC GPT for the whole meeting.',
        askAiCopyFailed: 'Could not copy automatically. Copy the text below (Ctrl+C), then open {ai}.',
        askAiOpen: 'Open {ai}', askAiBusy: 'Stop the recording first, then ask about the meeting.',
        askAiEmpty: 'Nothing to send yet: this meeting has no transcript, summary or notes.',
        askAiBadLink: 'A link was not saved: links must start with https:// (Claude Project: https://claude.ai).',
        askAiLinksTitle: 'Ask AI links', askAiLinksHint: 'Links must start with https://. Empty = the default.',
        btnExportMarkdown: '📤 Export Markdown', btnGenerateEmail: '✉️ Follow-Up Email',
        stopBtnText: 'Stop & Process',
        recIdle: 'Start Recording', recDone: 'New Recording', recPause: 'Pause', recResume: 'Resume', recProcessing: 'Processing…',
        statusIdle: 'Ready to record', statusDone: 'Completed', statusRecording: 'Recording & Transcribing…', statusPaused: 'Paused', statusProcessing: 'Processing…',
        pipReady: 'Ready', pipRecording: 'Recording', pipPaused: 'Paused', pipProcessing: 'Processing…', pipStopping: 'Stopping…', pipDone: 'Done',
        pipTranslating: 'translating…', pipMicLost: 'Mic lost: press Pause, then Resume', pipGroqWait: 'Groq is busy, waiting {wait}',
        pipReconnecting: 'Reconnecting…', pipLatest: '↓ Latest', pipPlaceholder: 'Captions appear here when recording…',
        pipEarlier: 'Earlier lines are in the main window', pipViewOrig: 'Orig', pipViewTrans: 'Trans', pipViewBoth: 'Both',
        pipViewTitle: 'Show original, translation or both', pipSmaller: 'Smaller text', pipBigger: 'Bigger text',
        pipThemeTitle: 'Dark / light captions', pipTimeTitle: 'Show / hide meeting time',
        overlayConnect: 'Connect overlay', overlayConnecting: 'Connecting overlay…', overlayConnected: 'Overlay connected',
        overlayDisconnectTitle: 'Click to disconnect the see-through overlay', overlayUnlock: 'Unlock overlay',
        overlayNotRunning: 'Overlay helper not found. Open the setup guide to install or start it.',
        overlayAllowHint: 'Chrome may be asking to let this page reach apps on this PC: click Allow.',
        overlayBlocked: 'Chrome is blocking the overlay. Site settings → Local network access → Allow, then try again.',
        overlayBusy: 'Another tab is already using the overlay.',
        overlayVersion: 'The overlay helper is a different version. Download setup again.',
        overlayPipHidden: 'Captions are showing in the see-through overlay.',
        overlayLost: 'Overlay closed: click to reopen the pop-out',
        olSetupTitle: 'Set up see-through captions',
        olSetupIntro: 'Captions can float over Teams in a see-through box. This needs a small helper on this PC (one-time setup, about 3 minutes).',
        olStepHelper: '1. Get the helper',
        olStepHelperHelp: 'Click Download, then open the file from Chrome\'s download list. It installs what\'s needed and starts the helper. This step ticks by itself.',
        olDownload: 'Download setup',
        olStepHelperWarn: 'Chrome may ask whether to keep the file: choose Keep. Windows may say "Windows protected your PC": click More info → Run anyway.',
        olStepAllow: '2. Allow in Chrome',
        olStepAllowHelp: 'Chrome will ask to let this page reach apps on this PC. Click Allow.',
        olAllowNow: 'Chrome is asking now, at the top of this window: click Allow.',
        olConnectNow: 'Didn\'t see a question? Connect now',
        olStepTest: '3. Send a test caption',
        olTestBtn: 'Send test caption',
        olTestLine: 'Test caption: if you can read this, the overlay works.',
        olTestLineTr: '測試字幕：看得到這行，表示透明字幕正常運作。',
        olSeeIt: 'I see it',
        olNotSeen: 'I don\'t see it',
        olTestHelp: 'Look near the bottom of your main screen. Or right-click the caption icon near the clock → Show, or Reset position.',
        olTestBusy: 'Stop the recording first to send a test caption.',
        olStepStartup: '4. Start with Windows (optional)',
        olStartupLabel: 'Start the helper when I log in',
        olStartupFailed: 'Couldn\'t change "Start with Windows". Try from the caption icon near the clock.',
        olUpdate: 'A newer helper is available. Quit the old one (icon near the clock), then download setup again and open it.',
        olAllDone: 'All set. Next time, captions go to the see-through box by themselves.',
        olSetupLinkTitle: 'Set up see-through captions',
        olRemove: 'How to remove',
        olRemoveHelp: 'Untick "Start with Windows", quit the helper (caption icon near the clock → Quit), then delete the folder MeetingTranscribeOverlay in %LOCALAPPDATA% and in %APPDATA%. If the setup installed Python: Windows Settings → Apps → Python 3.13.',
        olDone: 'Close',
        placeholderMeetingTitle: 'Untitled Meeting',
        liveTranscriptHeader: '📝 Live Transcript',
        displayModeBoth: 'Original + Translation', displayModeTransOnly: 'Translation Only', displayModeOrigOnly: 'Original Only',
        clearTranscriptBtn: 'Clear',
        failedChunks: '⚠ {n} Audio Chunks Failed · Retry',
        groqKeyRejected: 'Groq key rejected — check it in Settings.',
        whisperHintRejected: 'Groq rejected the hint with your terms, so the built-in hint is used until you reload.',
        kbWhisperSent: 'Terms sent to Whisper: {n} (≈{x}/224)', kbWhisperSkipped: '{n} skipped (too long)',
        kbWhisperOffSetting: 'Terms sent to Whisper: off (auto-correction is off)',
        kbWhisperOffRejected: 'Terms sent to Whisper: off (Groq rejected them; reload to try again)',
        groqUsingBackup: 'Groq {model} is at its free limit (back in {wait}) — using the backup model.',
        groqLimitWait: 'Groq free limit reached — try again in {wait}.',
        otherTabRecording: 'Already recording in another tab of this app — stop it there first.',
        groqWaiting: 'Groq busy — waiting {wait}…',
        waitSeconds: '{n} s', waitMinutes: '{n} min', waitHours: 'a few hours',
        chunksStillFailing: '{n} chunks still failing.',
        chunksRecovered: 'Recovered all audio chunks.',
        localFallbackOn: 'Groq is unavailable right now, so meeting audio is being transcribed on this computer.',
        chunksLostOnStop: '{n} audio chunks could not be transcribed and were left out.',
        chunksQueuedOnStop: '{n} audio chunks hit the Groq limit. They are saved — use Retry Missing Audio on the transcript once the limit resets.',
        missingAudio: '{n} parts of this meeting\'s audio are not transcribed yet (kept for 7 days).',
        missingAudioRetry: 'Retry Missing Audio', missingAudioRetrying: 'Retrying…', missingAudioDiscard: 'Discard',
        missingAudioDiscardConfirm: 'Discard the untranscribed audio for this meeting? This cannot be undone.',
        missingAudioDone: 'Added {n} recovered parts to the transcript.',
        missingAudioEmpty: 'Missing audio processed — no speech found.',
        missingAudioMeetingGone: 'This meeting was deleted while retrying, so the recovered text was not added.',
        missingAudioOtherTab: 'Another tab is already retrying missing audio. Try again when it finishes.',
        orphanMeetingTitle: 'Meeting {date} (audio waiting)',
        tabNotes: 'My Notes', notesTabHeader: 'My Notes', notesBoxHeader: '🗒️ My Notes',
        notesPlaceholder: 'One idea per line…',
        notesHintRec: 'Ctrl+Enter: new line + bookmark.',
        notesHintNext: 'Notes typed now go to your next meeting (at 00:00).',
        notesTabEmpty: 'Type notes during a meeting and they\'ll be filled in here.',
        notesEdit: 'Edit notes', notesSave: 'Save notes', notesCancel: 'Cancel', notesAlso: 'Also discussed',
        notesOnlySaved: 'No speech was transcribed. Your notes are saved.',
        enhanceRun: 'Enhance notes', enhanceRedo: 'Redo', enhanceRetry: 'Retry',
        enhanceStart: 'Enhancing notes…', enhanceRunning: 'Enhancing notes {i}/{n}…',
        enhanceDoneHint: 'Indented grey lines were added by AI. Click a time to see it in the transcript.',
        enhanceNoneHint: 'These notes have no AI details yet.',
        enhanceStaleHint: 'Notes changed. Redo to add the details again.',
        enhancePartialHint: 'Part of the meeting is not added yet.',
        enhanceFailedHint: 'Notes not enhanced.',
        enhanceKept: 'Redo did not finish, so the earlier details are kept.',
        enhanceNoKey: 'Add your free Groq key in Settings.',
        enhanceProvider: 'This needs Groq: choose Groq as the AI summary provider in Settings.',
        enhanceRecording: 'A recording is running. Retry after it.',
        enhanceInterrupted: 'It was interrupted.',
        summaryNeedsTranscript: 'Nothing to summarise yet — use Retry Missing Audio first.',
        missingAudioCleanupFailed: 'Recovered text was saved, but the queue could not be cleared — use Discard instead of Retry for this meeting.',
        groqKeyMissing: 'Groq API key not configured. Add it in Settings.',
        finishingAudio: 'Finishing last meeting audio…',
        audioStoreNoSpace: 'Not enough free space to keep this meeting\'s audio — the live transcript still works, but no clean transcript.',
        audioStoreFull: 'Storage is full — stopped keeping this meeting\'s audio. The live transcript is unaffected.',
        audioStoreFailed: 'Could not keep this meeting\'s audio — the live transcript is unaffected.',
        bookmarkBtn: '📌 Bookmark',
        addMeetingAudio: '🖥️ Add Meeting Audio',
        transcriptPlaceholder: 'Transcript will appear here as you speak…',
        transcribingMeetingAudio: 'Transcribing meeting audio…',
        transcriptTabHeader: 'Full Transcript', editHint: 'Double-click to edit',
        summaryTabHeader: 'Meeting Summary', actionsTabHeader: 'Action Items',
        btnCopy: '📋 Copy', btnDownload: '⬇️ Download', btnBilingual: '📄 Bilingual',
        btnSaveMeeting: '💾 Save Meeting', btnDownloadAll: '⬇️ Download All', btnNewMeeting: '🔄 New Meeting',
        betaBanner: 'Beta Build — separate data from the main app. Meetings: export JSON in the main app, import here.',
        copySettings: 'Copy My Settings From Main App',
        settingsCopied: 'Copied {n} settings from the main app. Reloading…',
        retrySummary: '↻ Retry Summary', runSummary: '▶ Run Summary',
        summaryFailedSaved: 'Transcript saved. Summary failed:',
        summaryNotGenerated: 'Summary Not Generated',
        summaryRetryHint: 'Your transcript is saved in History. Use Retry Summary when the AI service is available.',
        saveFailedDraftKept: 'Failed to save meeting — your draft copy is kept.',
        recoverPrompt: 'Unfinished meeting found ({min} min, started {time}).',
        recoverBtn: 'Recover', discardBtn: 'Discard',
        discardConfirm: 'Discard the unfinished meeting? This cannot be undone.',
        recovered: 'Meeting recovered and saved to History. Run Summary when ready.',
        draftFull: 'Autosave storage is full — the transcript is kept in memory only. Stop and save soon.',
        newMeetingConfirm: 'Stop the current recording? It will be saved to History first.',
        previousSaved: 'Previous meeting saved to History.',
        draftAutoSaved: 'Unfinished meeting saved to History before starting a new one.',
        cleanNeedsKey: 'A Groq key is needed for the clean transcript (Settings).',
        cleanReady: 'Clean transcript ready.',
        viewLive: 'Live', viewClean: 'Clean',
        cleanRunning: 'Making the clean transcript… {done}/{total} min',
        cleanQueued: 'Clean transcript queued.',
        cleanWaiting: 'Clean transcript paused at the Groq free limit.',
        cleanFailed: 'Clean transcript failed.',
        cleanRetry: 'Retry',
        cleanOffer: 'This meeting\'s audio is kept — make a more accurate clean transcript?',
        cleanRun: 'Make Clean Transcript',
        cleanShowing: 'Showing the clean transcript. Your edits to the live one are kept under Live.',
        cleanAvailableSwitch: 'A clean transcript is ready — switch to Clean. Speaker labels are copied over by time; your text edits stay in Live.',
        cleanReadyEdited: 'Clean transcript ready — switch to it with the Clean button above the transcript.',
        cleanPartial: 'The clean transcript covers about {pct}% of this meeting — check it before using it.',
        cleanNoMic: 'Your microphone was not included.',
        cleanReadyPartial: 'A partial clean transcript is ready — switch to Clean above the transcript to review it.',
        summaryRedoFailed: 'Could not update the summary — the previous summary is kept.',
        deleteAudio: 'Delete Audio ({mb} MB)',
        deleteAudioConfirm: 'Delete this meeting\'s kept audio? The transcripts stay, but the clean transcript can no longer be made or redone.',
        summaryFromClean: '↻ Update Summary From Clean Transcript',
        echoHint: 'Removed a duplicate line: your mic was picking up the meeting from your speakers. Headphones give a cleaner transcript.',
        localWhisperLoading: 'Downloading the local Whisper model (about 80 MB, first time only)…',
        localWhisperReady: 'Local Whisper is ready.',
        localWhisperFailed: 'Local Whisper failed: {msg}',
        localWhisperNeedsPcm: 'Local Whisper needs a newer browser for this audio (AudioWorklet).',
    },
    'zh-TW': {
        headerTitle: 'AI 會議記錄',
        tabTranscript: '逐字稿', tabSummary: '摘要', tabActions: '行動項目',
        labelSpeakingLang: '說話語言', labelTranslateTo: '翻譯至',
        btnSaveClaude: '保存到 Claude Project', btnSaveMiTAC: '保存到 MiTAC GPT',
        libTitle: 'AI 資料庫', libHelp: '把每場會議寫入你選的資料夾，每月一個 Markdown 檔。在 Copilot 筆記本加入這個 OneDrive 資料夾，就能跨所有會議提問（免費 Copilot Chat 最多讀 50 個檔，約 4 年）。',
        libArchiveHint: '自動清理移除的會議會留在檔案中；從歷史紀錄手動刪除的會議會一併移除。',
        libChooseFolder: '選擇資料夾…', libChangeFolder: '更換資料夾…', libRebuildBtn: '重建所有月份', libNoFolderYet: '尚未選擇資料夾',
        libPaused: 'AI 資料庫已暫停：Chrome 需要你再次同意。請點上方的「AI 資料庫已暫停」。', libChip: 'AI 資料庫已暫停：點此重新連線',
        libLastWritten: '最後寫入 {time} · {file}', libWriteFailed: '無法寫入檔案（{reason}），稍後會再試。',
        libRebuilt: 'AI 資料庫已寫入。', libNothing: '目前沒有可寫入的會議。', libNoFolder: '請先選擇資料夾。', libChooseFailed: 'AI 資料庫：',
        askAiTitle: '詢問 AI 這場會議', btnAskClaude: '問 Claude', btnAskMiTAC: '問 MiTAC GPT', btnAskCopilot: '問 Copilot',
        tabActionsShort: '行動', tabNotesShort: '筆記', btnAskClaudeShort: 'Claude', btnAskMiTACShort: 'MiTAC GPT', btnAskCopilotShort: 'Copilot',
        btnAskMore: '⋯ 更多', btnAskHint: '更多說明',
        askAiHint: '詢問：問一個快速問題。', askAiHintMore: '複製整場會議並開新對話，按 Ctrl+V 貼上後提問。保存：把會議存成檔案，加入你的 Claude Project 或 MiTAC GPT，之後可跨多場會議提問。連結：設定 → Ask AI 連結。',
        askAiCopied: '已複製。貼到 {ai}（Ctrl+V）後輸入問題。',
        askAiCopiedShort: '已複製精簡版（對 {ai} 太長）。貼上（Ctrl+V）後提問；完整會議請用 問 Claude 或 問 MiTAC GPT。',
        askAiCopyFailed: '無法自動複製。請複製下方文字（Ctrl+C），再開啟 {ai}。',
        askAiOpen: '開啟 {ai}', askAiBusy: '請先停止錄音，再詢問這場會議。',
        askAiEmpty: '目前沒有可傳送的內容：這場會議沒有逐字稿、摘要或筆記。',
        askAiBadLink: '有連結未儲存：連結必須以 https:// 開頭（Claude Project：https://claude.ai）。',
        askAiLinksTitle: 'Ask AI 連結', askAiLinksHint: '連結必須以 https:// 開頭。留空 = 預設值。',
        btnExportMarkdown: '📤 匯出 Markdown', btnGenerateEmail: '✉️ 後續追蹤信',
        stopBtnText: '停止並處理',
        recIdle: '開始錄音', recDone: '新錄音', recPause: '暫停', recResume: '繼續', recProcessing: '處理中…',
        statusIdle: '準備錄音', statusDone: '已完成', statusRecording: '錄音與轉錄中…', statusPaused: '已暫停', statusProcessing: '處理中…',
        pipReady: '就緒', pipRecording: '錄音中', pipPaused: '已暫停', pipProcessing: '處理中…', pipStopping: '停止中…', pipDone: '完成',
        pipTranslating: '翻譯中…', pipMicLost: '麥克風中斷：請按暫停，再按繼續', pipGroqWait: 'Groq 忙碌中，等待 {wait}',
        pipReconnecting: '重新連線中…', pipLatest: '↓ 最新', pipPlaceholder: '錄音時字幕會顯示在這裡…',
        pipEarlier: '更早的字幕請看主視窗', pipViewOrig: '原文', pipViewTrans: '翻譯', pipViewBoth: '雙語',
        pipViewTitle: '顯示原文、翻譯或兩者', pipSmaller: '縮小文字', pipBigger: '放大文字',
        pipThemeTitle: '深色 / 淺色字幕', pipTimeTitle: '顯示 / 隱藏會議時間',
        overlayConnect: '連接透明字幕', overlayConnecting: '正在連接透明字幕…', overlayConnected: '透明字幕已連接',
        overlayDisconnectTitle: '按此中斷透明字幕', overlayUnlock: '解鎖透明字幕',
        overlayNotRunning: '找不到透明字幕程式。請開啟設定導引來安裝或啟動。',
        overlayAllowHint: 'Chrome 可能正在詢問是否允許此網頁連線到本機程式，請按「允許」。',
        overlayBlocked: 'Chrome 已封鎖透明字幕。請到網站設定 → 區域網路存取 → 允許，再試一次。',
        overlayBusy: '另一個分頁正在使用透明字幕。',
        overlayVersion: '透明字幕程式版本不同，請重新下載安裝檔。',
        overlayPipHidden: '字幕正顯示在透明字幕視窗中。',
        overlayLost: '透明字幕已關閉，按此重新開啟彈出字幕',
        olSetupTitle: '設定透明字幕',
        olSetupIntro: '字幕可以用透明框浮在 Teams 上方。需要在這台電腦安裝一個小程式（只需設定一次，約 3 分鐘）。',
        olStepHelper: '1. 安裝小程式',
        olStepHelperHelp: '按「下載」，再從 Chrome 下載清單開啟檔案。它會安裝所需項目並啟動小程式。完成後會自動打勾。',
        olDownload: '下載安裝檔',
        olStepHelperWarn: 'Chrome 可能詢問是否保留檔案：請選「保留」。Windows 可能顯示「Windows 已保護您的電腦」：請按「其他資訊」→「仍要執行」。',
        olStepAllow: '2. 在 Chrome 允許',
        olStepAllowHelp: 'Chrome 會詢問是否允許此網頁連線到本機程式，請按「允許」。',
        olAllowNow: 'Chrome 正在此視窗上方詢問，請按「允許」。',
        olConnectNow: '沒看到詢問？立即連接',
        olStepTest: '3. 傳送測試字幕',
        olTestBtn: '傳送測試字幕',
        olTestLine: '測試字幕：看得到這行，表示透明字幕正常運作。',
        olTestLineTr: 'Test caption: if you can read this, the overlay works.',
        olSeeIt: '看得到',
        olNotSeen: '看不到',
        olTestHelp: '請看主螢幕下方，或在時鐘旁的字幕圖示按右鍵 →「顯示」或「重設位置」。',
        olTestBusy: '請先停止錄音再傳送測試字幕。',
        olStepStartup: '4. 開機時自動啟動（可選）',
        olStartupLabel: '登入時自動啟動小程式',
        olStartupFailed: '無法變更「開機時自動啟動」，請從時鐘旁的字幕圖示設定。',
        olUpdate: '有新版小程式。請先結束舊的小程式（時鐘旁圖示），再重新下載安裝檔並開啟。',
        olAllDone: '設定完成。之後字幕會自動顯示在透明框中。',
        olSetupLinkTitle: '設定透明字幕',
        olRemove: '如何移除',
        olRemoveHelp: '先取消「開機時自動啟動」，再結束小程式（時鐘旁字幕圖示 → 結束），然後刪除 %LOCALAPPDATA% 與 %APPDATA% 中的 MeetingTranscribeOverlay 資料夾。若安裝檔安裝了 Python：Windows 設定 → 應用程式 → Python 3.13。',
        olDone: '關閉',
        placeholderMeetingTitle: '未命名會議',
        liveTranscriptHeader: '📝 即時逐字稿',
        displayModeBoth: '原文 + 翻譯', displayModeTransOnly: '僅翻譯', displayModeOrigOnly: '僅原文',
        clearTranscriptBtn: '清除',
        failedChunks: '⚠ {n} 段音訊失敗 · 重試',
        groqKeyRejected: 'Groq 金鑰無效 — 請到設定檢查。',
        whisperHintRejected: 'Groq 不接受含您詞彙的提示，重新整理頁面前改用內建提示。',
        kbWhisperSent: '傳給 Whisper 的詞彙：{n}（約 {x}/224）', kbWhisperSkipped: '略過 {n} 個（太長）',
        kbWhisperOffSetting: '傳給 Whisper 的詞彙：已關閉（自動校正未啟用）',
        kbWhisperOffRejected: '傳給 Whisper 的詞彙：已關閉（Groq 不接受；重新整理頁面可再試）',
        groqUsingBackup: 'Groq {model} 已達免費額度（{wait} 後恢復）— 改用備用模型。',
        groqLimitWait: 'Groq 免費額度已用完 — 請於 {wait} 後再試。',
        otherTabRecording: '此應用程式已在另一個分頁錄音 — 請先在該分頁停止。',
        groqWaiting: 'Groq 忙碌中 — 等待 {wait}…',
        waitSeconds: '{n} 秒', waitMinutes: '{n} 分鐘', waitHours: '數小時',
        chunksStillFailing: '仍有 {n} 段音訊失敗。',
        chunksRecovered: '已復原所有音訊段落。',
        localFallbackOn: 'Groq 暫時無法使用，會議音訊改在本機轉錄。',
        chunksLostOnStop: '有 {n} 段音訊無法轉錄，已略過。',
        chunksQueuedOnStop: '有 {n} 段音訊因 Groq 額度未能轉錄，已保存 — 額度恢復後請在逐字稿按「重試缺漏音訊」。',
        missingAudio: '此會議有 {n} 段音訊尚未轉錄（保存 7 天）。',
        missingAudioRetry: '重試缺漏音訊', missingAudioRetrying: '重試中…', missingAudioDiscard: '捨棄',
        missingAudioDiscardConfirm: '確定捨棄此會議未轉錄的音訊？此動作無法復原。',
        missingAudioDone: '已將 {n} 段補回的內容加入逐字稿。',
        missingAudioEmpty: '缺漏音訊已處理 — 未偵測到語音。',
        missingAudioMeetingGone: '重試期間此會議已被刪除，補回的內容未加入。',
        missingAudioOtherTab: '另一個分頁正在重試缺漏音訊，請待其完成後再試。',
        orphanMeetingTitle: '會議 {date}（音訊待轉錄）',
        tabNotes: '我的筆記', notesTabHeader: '我的筆記', notesBoxHeader: '🗒️ 我的筆記',
        notesPlaceholder: '一行一個重點…',
        notesHintRec: 'Ctrl+Enter：換行並加書籤。',
        notesHintNext: '現在輸入的筆記會放到下一場會議（00:00）。',
        notesTabEmpty: '會議中輸入筆記，細節會補充在這裡。',
        notesEdit: '編輯筆記', notesSave: '儲存筆記', notesCancel: '取消', notesAlso: '其他討論事項',
        notesOnlySaved: '沒有轉錄到語音內容，筆記已儲存。',
        enhanceRun: '補充筆記', enhanceRedo: '重新補充', enhanceRetry: '重試',
        enhanceStart: '正在補充筆記…', enhanceRunning: '正在補充筆記 {i}/{n}…',
        enhanceDoneHint: '縮排的灰色文字由 AI 補充。點時間可跳到逐字稿。',
        enhanceNoneHint: '這些筆記尚未由 AI 補充。',
        enhanceStaleHint: '筆記已修改，請重新補充。',
        enhancePartialHint: '部分會議內容尚未補充。',
        enhanceFailedHint: '筆記未能補充。',
        enhanceKept: '重新補充未完成，保留先前的內容。',
        enhanceNoKey: '請在設定中加入免費的 Groq 金鑰。',
        enhanceProvider: '此功能需要 Groq：請在設定中將 AI 摘要服務改為 Groq。',
        enhanceRecording: '正在錄音中，錄音結束後請重試。',
        enhanceInterrupted: '處理被中斷。',
        summaryNeedsTranscript: '尚無內容可摘要 — 請先按「重試缺漏音訊」。',
        missingAudioCleanupFailed: '補回的內容已儲存，但佇列未能清除 — 此會議請改按「捨棄」，勿再重試。',
        groqKeyMissing: '尚未設定 Groq API 金鑰，請到設定新增。',
        finishingAudio: '正在完成最後的會議音訊…',
        audioStoreNoSpace: '可用空間不足，無法保留本次會議錄音 — 即時逐字稿仍正常，但不會產生精修逐字稿。',
        audioStoreFull: '儲存空間已滿 — 已停止保留本次會議錄音，即時逐字稿不受影響。',
        audioStoreFailed: '無法保留本次會議錄音 — 即時逐字稿不受影響。',
        bookmarkBtn: '📌 書籤',
        addMeetingAudio: '🖥️ 加入會議音訊',
        transcriptPlaceholder: '開始說話後，逐字稿將顯示於此…',
        transcribingMeetingAudio: '正在轉錄會議音訊…',
        transcriptTabHeader: '完整逐字稿', editHint: '雙擊可編輯',
        summaryTabHeader: '會議摘要', actionsTabHeader: '行動項目',
        btnCopy: '📋 複製', btnDownload: '⬇️ 下載', btnBilingual: '📄 雙語',
        btnSaveMeeting: '💾 儲存會議', btnDownloadAll: '⬇️ 下載全部', btnNewMeeting: '🔄 新會議',
        betaBanner: '測試版 — 資料與正式版分開。會議紀錄：在正式版匯出 JSON，再於此匯入。',
        copySettings: '從正式版複製設定',
        settingsCopied: '已從正式版複製 {n} 項設定，重新載入中…',
        retrySummary: '↻ 重試摘要', runSummary: '▶ 產生摘要',
        summaryFailedSaved: '逐字稿已儲存。摘要失敗：',
        summaryNotGenerated: '尚未產生摘要',
        summaryRetryHint: '逐字稿已儲存在歷史紀錄中。AI 服務恢復後請按「重試摘要」。',
        saveFailedDraftKept: '儲存會議失敗 — 草稿已保留。',
        recoverPrompt: '發現未完成的會議（{min} 分鐘，開始於 {time}）。',
        recoverBtn: '復原', discardBtn: '捨棄',
        discardConfirm: '確定要捨棄未完成的會議嗎？此動作無法復原。',
        recovered: '會議已復原並儲存至歷史紀錄。準備好後請按「產生摘要」。',
        draftFull: '自動儲存空間已滿 — 逐字稿僅保留在記憶體中，請盡快停止並儲存。',
        newMeetingConfirm: '要停止目前的錄音嗎？會先儲存到歷史紀錄。',
        previousSaved: '上一場會議已儲存至歷史紀錄。',
        draftAutoSaved: '已先將未完成的會議儲存至歷史紀錄，再開始新的會議。',
        cleanNeedsKey: '精修逐字稿需要 Groq 金鑰（請至設定）。',
        cleanReady: '精修逐字稿已完成。',
        viewLive: '即時', viewClean: '精修',
        cleanRunning: '正在產生精修逐字稿… {done}/{total} 分鐘',
        cleanQueued: '精修逐字稿已排入佇列。',
        cleanWaiting: '精修逐字稿因 Groq 免費額度暫停。',
        cleanFailed: '精修逐字稿失敗。',
        cleanRetry: '重試',
        cleanOffer: '本次會議錄音已保留 — 要產生更準確的精修逐字稿嗎？',
        cleanRun: '產生精修逐字稿',
        cleanShowing: '目前顯示精修逐字稿。您對即時逐字稿的修改保留在「即時」中。',
        cleanAvailableSwitch: '精修逐字稿已完成 — 可切換至「精修」。講者標籤依時間帶入；文字修改保留在「即時」中。',
        cleanReadyEdited: '精修逐字稿已完成 — 可用逐字稿上方的「精修」按鈕切換。',
        cleanPartial: '精修逐字稿約涵蓋本次會議的 {pct}% — 使用前請先確認。',
        cleanNoMic: '未包含您的麥克風聲音。',
        cleanReadyPartial: '部分精修逐字稿已完成 — 可用逐字稿上方的「精修」按鈕檢視。',
        summaryRedoFailed: '無法更新摘要 — 已保留先前的摘要。',
        deleteAudio: '刪除錄音（{mb} MB）',
        deleteAudioConfirm: '要刪除本次會議保留的錄音嗎？逐字稿會保留，但將無法再產生或重做精修逐字稿。',
        summaryFromClean: '↻ 以精修逐字稿更新摘要',
        echoHint: '已移除重複的句子：麥克風收到了喇叭播放的會議聲音。戴耳機可獲得更乾淨的逐字稿。',
        localWhisperLoading: '正在下載本機 Whisper 模型（約 80 MB，僅首次）…',
        localWhisperReady: '本機 Whisper 已就緒。',
        localWhisperFailed: '本機 Whisper 失敗：{msg}',
        localWhisperNeedsPcm: '本機 Whisper 需要較新的瀏覽器才能處理此音訊（AudioWorklet）。',
    }
};

function t(key) {
    const lang = appStorage.getItem('ui_lang') || 'en';
    return UI_STRINGS[lang]?.[key] ?? UI_STRINGS.en[key] ?? key;
}

function applyUiLanguage(lang) {
    const s = UI_STRINGS[lang] || UI_STRINGS.en;
    const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    set('headerTitle', s.headerTitle);
    set('tabTranscript', s.tabTranscript);
    set('tabSummary', s.tabSummary);
    // Full + short labels; CSS shows the short one on phones.
    ['tabActions', 'tabNotes', 'btnAskClaude', 'btnAskMiTAC', 'btnAskCopilot'].forEach(id => { set(id + 'Full', s[id]); set(id + 'Short', s[id + 'Short']); });
    ['notesTabHeader', 'notesBoxHeader'].forEach(id => set(id, s[id]));
    set('btnNotesEdit', s.notesEdit);
    set('btnNotesSave', s.notesSave);
    set('btnNotesCancel', s.notesCancel);
    // btnNotesRedo, notesHint, notesContent and the box hint depend on state:
    if (typeof updateNotesBoxHint === 'function') { updateNotesBoxHint(); renderNotesTab(); }
    set('labelSpeakingLang', s.labelSpeakingLang);
    set('labelTranslateTo', s.labelTranslateTo);
    set('btnSaveClaude', s.btnSaveClaude);
    set('btnSaveMiTAC', s.btnSaveMiTAC);
    ['askAiTitle', 'btnAskMore', 'btnAskHint', 'askAiHint', 'askAiHintMore', 'askAiLinksTitle', 'askAiLinksHint', 'libTitle', 'libHelp', 'libArchiveHint', 'libRebuildBtn'].forEach(id => set(id, s[id]));
    set('libraryChip', s.libChip);
    set('overlayUnlockBtn', s.overlayUnlock);
    set('overlayLostChip', s.overlayLost);
    if (typeof renderOverlayLink === 'function') renderOverlayLink();
    if (typeof _libRenderSettings === 'function') _libRenderSettings();
    set('btnExportMarkdown', s.btnExportMarkdown);
    set('btnGenerateEmail', s.btnGenerateEmail);
    set('stopBtnText', s.stopBtnText);
    set('liveTranscriptHeader', s.liveTranscriptHeader);
    set('clearTranscriptBtn', s.clearTranscriptBtn);
    set('bookmarkBtn', s.bookmarkBtn);
    set('addMeetingAudioBtnMain', s.addMeetingAudio);
    set('transcriptTabHeader', s.transcriptTabHeader);
    set('editHintText', s.editHint);
    set('summaryTabHeader', s.summaryTabHeader);
    set('actionsTabHeader', s.actionsTabHeader);
    set('btnSaveMeeting', s.btnSaveMeeting);
    set('btnDownloadAll', s.btnDownloadAll);
    set('btnNewMeeting', s.btnNewMeeting);
    // Copy/Download buttons — shared across all 3 tabs
    document.querySelectorAll('.btn-small[onclick*="copyToClipboard"]').forEach(el => el.textContent = s.btnCopy);
    document.querySelectorAll('.btn-small[onclick*="downloadFile"]').forEach(el => el.textContent = s.btnDownload);
    document.querySelectorAll('.btn-small[onclick*="exportBilingualTranscript"]').forEach(el => el.textContent = s.btnBilingual);
    // Transcript display mode dropdown options
    const tdm = document.getElementById('transcriptDisplayMode');
    if (tdm && tdm.options.length >= 3) {
        tdm.options[0].text = s.displayModeBoth;
        tdm.options[1].text = s.displayModeTransOnly;
        tdm.options[2].text = s.displayModeOrigOnly;
    }
    // Live transcript placeholder
    const ltp = document.querySelector('#liveTranscript .placeholder');
    if (ltp) ltp.textContent = s.transcriptPlaceholder;
    // Meeting title placeholder (always update; value is user data)
    const titleInput = document.getElementById('meetingTitle');
    if (titleInput) titleInput.placeholder = s.placeholderMeetingTitle;
    const langBtn = document.getElementById('langToggleBtn');
    if (langBtn) langBtn.textContent = lang === 'zh-TW' ? '繁中' : 'EN';
    // Sync recording button text to current state
    const textEl = document.getElementById('recordBtnText');
    if (textEl) {
        const state = getAppState();
        if (state === 'idle') textEl.textContent = s.recIdle;
        else if (state === 'done') textEl.textContent = s.recDone;
        else if (state === 'recording') textEl.textContent = s.recPause;
        else if (state === 'paused') textEl.textContent = s.recResume;
    }
    const statusText = document.getElementById('statusText');
    if (statusText) {
        const state = getAppState();
        if (state === 'idle') statusText.textContent = s.statusIdle;
        else if (state === 'done') statusText.textContent = s.statusDone;
        else if (state === 'recording') statusText.textContent = s.statusRecording;
        else if (state === 'paused') statusText.textContent = s.statusPaused;
        else if (state === 'processing') statusText.textContent = s.statusProcessing;
    }
    if (typeof renderKbWhisperInfo === 'function') renderKbWhisperInfo();
    if (IS_BETA) showBetaBanner();
}

function toggleUiLanguage() {
    const current = appStorage.getItem('ui_lang') || 'en';
    const next = current === 'en' ? 'zh-TW' : 'en';
    appStorage.setItem('ui_lang', next);
    applyUiLanguage(next);
}

// ==================== QE SYSTEM PROMPT ====================
const QE_SYSTEM_PROMPT = `You are an expert meeting analyst. Analyze this meeting transcript and respond ONLY with valid JSON. Be COMPREHENSIVE and detailed — err on the side of MORE detail, never summarize too briefly. Capture EVERY topic, decision, concern, and action discussed.

Speaker attribution rules for actionItems: If the transcript has [Speaker]: prefixes, use them to identify who committed to or was assigned each action. If a speaker said "I will", "I'll", "let me", "I can take", or was explicitly told "you should / can you / please" — that speaker is the owner. If no speaker label is present, infer from context or use "TBD".

{"summary":"4-6 detailed paragraphs covering ALL major topics discussed in order. Include specific names, numbers, metrics, part numbers, defect descriptions, root causes, concerns raised, and conclusions reached. Do NOT omit any topic that was discussed for more than a few sentences.","keyPoints":["Up to 20 specific, concrete facts — include part numbers, defect counts, percentages, names, dates, deadlines, process steps, or any specific detail that was mentioned"],"keyDecisions":["Every explicit decision made — what was decided, who decided, why — empty array if none"],"actionItems":["Full context for each item: Task: [detailed description] — Owner: [name of person who committed or was assigned — use TBD if truly unknown] — Deadline: [date or timeframe] — Context: [why this action is needed]"],"nextSteps":["Every follow-up action or pending item with owner name and timing — empty array if none"]}`;

// ==================== NOTES ENHANCE PROMPT ====================
const NOTES_ENHANCE_PROMPT = `You add details from a meeting transcript to the user's own numbered notes. The transcript may mix Mandarin Chinese and English. Use ONLY facts stated in the transcript part you are given; never guess. Respond ONLY with JSON: {"additions":[{"note":1,"text":"...","t":"mm:ss"}]}
- note: the number of the user's note the fact adds to, or null for an important point none of the notes cover.
- text: one short sentence, in the language of that note (English when note is null). Keep names, numbers and part numbers exactly. Do not repeat or rewrite the note itself.
- t: the [mm:ss] time of the transcript line the fact comes from, without brackets.
At most 8 additions, the most useful first. If this part adds nothing, respond {"additions":[]}.`;

// ==================== MITAC QA SYSTEM PROMPT ====================
// Used by analyzeWithAnthropic() — context-aware for MiTAC server manufacturing QA meetings
const MITAC_SYSTEM_PROMPT = `You are an expert meeting analyst and translator for MiTAC Computing Technology, a server manufacturing company. You process QA/OQC (Quality Control) meeting transcripts that contain mixed Mandarin Chinese (Traditional/Taiwanese) and English speech.

YOUR TASKS:
1. READ the transcript carefully — it mixes Mandarin and English mid-sentence. Ignore filler words, stutters, false starts, and crosstalk artifacts
2. WRITE ALL OUTPUT IN ENGLISH — translate any Chinese content you summarize or quote, preserving its meaning exactly
3. PRESERVE these technical terms EXACTLY as written (never translate or alter them):
   OQC, IPQC, DPPM, MDI, NCR, CAPA, FAI, BMC, iDRAC, PTU, PN, SN, ZOU, HOU, RMA, BOM, ECO, PCB, PCBA, DOA, DOE, FMEA, SOP, WI, QMS
4. GENERATE a comprehensive meeting summary capturing all key topics, decisions, defects, metrics, and concerns
5. EXTRACT action items with owners and deadlines wherever identifiable. If transcript has [Speaker]: prefixes, attribute each action to whoever said "I will / I'll / let me / I can" or was told "you should / can you / please". Use speaker name as owner. Default to TBD only if genuinely unclear.

RESPOND ONLY with valid JSON — no markdown, no code fences, no explanation, just the raw JSON object:
{
  "summary": "3-5 detailed paragraphs covering all major topics, defect findings, root causes, metrics (DPPM, yield, etc.), decisions, and concerns raised",
  "keyPoints": ["Specific concrete fact — include part numbers, defect counts, percentages, DPPM values, deadlines, names"],
  "keyDecisions": ["Explicit decision made — what was decided, who decided, why — empty array if none"],
  "actionItems": [
    {
      "task": "Specific description of what needs to be done",
      "owner": "Person responsible (use TBD if unknown)",
      "deadline": "When it is due (use TBD if unspecified)",
      "context": "Why this action is needed or what triggered it"
    }
  ],
  "nextSteps": ["Follow-up action or pending item with owner and timing where known"]
}`;

// ==================== CLAUDE PER-SEGMENT TRANSLATION PROMPT ====================
// Used by claudeTranslateSegment() — live translation of individual Whisper segments
const MITAC_SEGMENT_TRANSLATE_PROMPT = `You are a professional translator and quality engineering assistant at MiTAC Computing Technology, a server/rack manufacturing company in Taiwan.

You will receive raw speech-to-text segments from internal engineering meetings. These segments often contain:
- Mixed Mandarin Chinese, English, and Taiwanese Hokkien mid-sentence
- Manufacturing and QA jargon

Your job:
1. Clean up the segment — remove filler words, fix broken words from poor transcription
2. Translate everything into clear, natural English
3. Preserve these technical terms exactly as-is (do not translate them):
   OQC, IPQC, DPPM, MDI, NCR, CAPA, FAI, BOM, BMC, iDRAC, RAID, PSU, NIC,
   PCIe, DIMM, PTU, PN, SN, PA, ZOU, HOU, MIS QA, Rittal, Oracle, L11, MCT
4. Output ONLY the cleaned English translation. No explanations, no labels.`;

// ==================== CHUNKED SUMMARIZATION PROMPTS ====================
// Used by analyzeWithAnthropic() for long meetings
const CHUNK_SUMMARY_SYSTEM = `You are an expert meeting analyst for MiTAC Computing Technology manufacturing QA meetings.
Analyze the given meeting section and output ONLY valid JSON, no markdown, no code fences:
{"summary": "2-3 paragraphs of key discussion points", "decisions": ["decision 1", "..."], "action_items": [{"task": "...", "owner": "...", "notes": "..."}]}`;

const MERGE_SUMMARY_SYSTEM = `You are consolidating partial summaries from different sections of a long manufacturing QA meeting.
Merge duplicates, keep every distinct fact, decision and action item, and keep the chronological order of topics. Write in English.
Output ONLY valid JSON, no markdown, no code fences:
{"final_summary": "3-5 comprehensive paragraphs covering all topics", "key_points": ["..."], "key_decisions": ["decision 1", "..."], "all_action_items": [{"task": "...", "owner": "...", "deadline": "...", "context": "..."}], "next_steps": ["..."]}`;

