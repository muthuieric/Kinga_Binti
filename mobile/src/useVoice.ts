import { useEffect, useState } from 'react';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, type RecordingOptions } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import type { NarrativeLanguage } from '@shared/domain';
import { explain } from '@shared/errors';
import { api } from './api/client';
import { useT } from './i18n';
import { duringSystemDialog, isCovered, useOnHide } from './lock';

// Enough for speech, and small enough for a slow connection.
const SPEECH: RecordingOptions = { ...RecordingPresets.HIGH_QUALITY, sampleRate: 16000, numberOfChannels: 1, bitRate: 32000, directory: 'cache' };

/** The recorder has to write a file. None may stay, also not after a crash. */
function deleteRecordings() {
  for (const name of ['Audio', 'ExpoAudio']) {
    try {
      const dir = new Directory(Paths.cache, name);
      if (dir.exists) dir.delete();
    } catch {
      // In use, or already gone. The next start tries again.
    }
  }
}

/** Records a voice and adds what was said to the story. Only our own server gets the recording. */
export function useVoice(onSpoken: (text: string) => void) {
  const { t } = useT();
  const recorder = useAudioRecorder(SPEECH);
  const [state, setState] = useState<'idle' | 'starting' | 'recording'>('idle');
  const [transcript, setTranscript] = useState<'none' | 'busy' | 'done' | 'empty'>('none');
  const [error, setError] = useState('');
  /** Only in memory, for another attempt. */
  const [recording, setRecording] = useState<{ bytes: Uint8Array; language: string } | null>(null);

  useEffect(() => {
    deleteRecordings();
    return deleteRecordings;
  }, []);

  const transcribe = async (bytes: Uint8Array, language: string) => {
    setError('');
    setTranscript('busy');
    try {
      const { transcript: spoken } = await api.transcribeAudio(bytes, language);
      if (spoken) onSpoken(spoken);
      setTranscript(spoken ? 'done' : 'empty');
      setRecording(null);
    } catch (e) {
      setTranscript('none');
      setRecording({ bytes, language });
      setError(t('notTranscribed', { reason: explain(t, e) }));
    }
  };

  const start = async () => {
    setError('');
    setTranscript('none');
    setRecording(null);
    setState('starting');
    try {
      const { granted } = await duringSystemDialog(requestRecordingPermissionsAsync);
      if (!granted) setError(t('micDenied'));
      // The user may have left while the phone was asking.
      if (!granted || isCovered()) return setState('idle');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setState('recording');
    } catch (e) {
      // Never fill in text here: anything in the box can be saved as a real story.
      setState('idle');
      deleteRecordings();
      setError(`${t('recFailed')} ${explain(t, e)}`);
    }
  };

  const stop = async (language: NarrativeLanguage | '') => {
    if (state !== 'recording') return;
    setState('idle');
    setTranscript('busy');
    let bytes: Uint8Array;
    try {
      await recorder.stop();
      bytes = new Uint8Array(await new File(recorder.uri ?? '').arrayBuffer());
    } catch (e) {
      setTranscript('none');
      return setError(`${t('recFailed')} ${explain(t, e)}`);
    } finally {
      deleteRecordings();
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
    await transcribe(bytes, language.toLowerCase());
  };

  /** Deletes the running recording before anything is sent, or else the last one. */
  const discard = async () => {
    setError('');
    setTranscript('none');
    setRecording(null);
    if (state !== 'recording') return;
    setState('starting'); // nothing else can start before it has stopped
    await recorder.stop().catch(() => {});
    deleteRecordings();
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    setState('idle');
  };

  return {
    state, transcript, error, start, stop, discard,
    /** Something is being said or written down, so the form must stay as it is. */
    active: state !== 'idle' || transcript === 'busy',
    retry: recording ? () => void transcribe(recording.bytes, recording.language) : undefined,
  };
}

/** Nobody should be recorded by an app that is out of sight. */
export const useStopOnHide = (voice: ReturnType<typeof useVoice>, language: NarrativeLanguage | '') =>
  useOnHide(() => void voice.stop(language));
