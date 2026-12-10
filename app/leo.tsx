import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BannerAdSlot } from '@/components/BannerAdSlot';
import { LeoMessageBubble } from '@/components/LeoMessage';
import { Screen } from '@/components/Screen';
import { BRAND } from '@/constants/brand';
import { classifyRequest } from '@/lib/ai-router';
import { canSendLeoMessage, conversationForRetry, newMessageId } from '@/lib/ai-retry';
import type { AiAttachment, ChatMessage, DetailLevel } from '@/lib/ai-types';
import { ConfigurationError } from '@/lib/errors';
import { isAbortLikeError, userLeoError } from '@/lib/ai-errors';
import { androidKeyboardAvoidanceInset } from '@/lib/keyboard-inset';
import { shouldApplyLeoResult } from '@/lib/leo-isolation';
import { dailyAiLimit } from '@/lib/entitlements';
import { formatDailyAiRemaining, summarizeDailyUsage } from '@/lib/ai-usage';
import { useAdsPause } from '@/providers/ads-provider';
import { useAuth } from '@/providers/auth-provider';
import { useStudy } from '@/providers/study-provider';
import { useTheme } from '@/providers/theme-provider';
import { aiService } from '@/services/ai';
import { leoSessionStore } from '@/services/leo-session';

const DETAILS: { id: DetailLevel; label: string }[] = [
  { id: 'short', label: 'Short' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'detailed', label: 'Detailed' },
];

async function readUriAsBase64(uri: string) {
  return new File(uri).base64();
}

function kindFromMime(mime: string, name: string): AiAttachment['kind'] {
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(name)) return 'image';
  if (mime.includes('pdf') || /\.pdf$/i.test(name)) return 'pdf';
  return 'text';
}

export default function Leo() {
  const { session } = useAuth();
  const { tasks, goals, progress, aiActivity, reloadAi } = useStudy();
  const aiUsage = summarizeDailyUsage(aiActivity, dailyAiLimit());
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const pinnedToBottom = useRef(true);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const restingWindowHeight = useRef(Dimensions.get('window').height);
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [detailLevel, setDetailLevel] = useState<DetailLevel>('balanced');
  const [attachments, setAttachments] = useState<AiAttachment[]>([]);
  const lastAttachments = useRef<AiAttachment[]>([]);
  const [conversationId, setConversationId] = useState(newMessageId());
  const [busy, setBusy] = useState(false);
  useAdsPause('leo', busy || keyboardVisible);
  const [statusLabel, setStatusLabel] = useState('');
  const ownerRef = useRef<string | null>(session?.id ?? null);
  const saveReady = useRef(false);
  const sendingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const studyContext = useMemo(
    () => ({
      tasks: tasks.slice(0, 20).map((task) => ({ title: task.title, scheduledAt: task.scheduledAt, completed: task.completed })),
      goals: goals.slice(0, 10).map((goal) => ({ title: goal.title, current: goal.currentValue, target: goal.targetValue })),
      focusMinutesThisWeek: Math.round(progress.weekSeconds / 60),
    }),
    [tasks, goals, progress.weekSeconds],
  );

  const clearLeoUi = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    sendingRef.current = false;
    setMessages([]);
    setAttachments([]);
    lastAttachments.current = [];
    setConversationId(newMessageId());
    setPrompt('');
    setStatusLabel('');
    setBusy(false);
  }, []);

  useEffect(() => {
    const userId = session?.id ?? null;
    ownerRef.current = userId;
    saveReady.current = false;

    if (!userId) {
      clearLeoUi();
      void leoSessionStore.clearShared();
      return;
    }

    let cancelled = false;
    void leoSessionStore.load(userId).then((cached) => {
      if (cancelled || ownerRef.current !== userId) return;
      if (cached) {
        setConversationId(cached.conversationId);
        setMessages(cached.messages);
        setAttachments([]);
        lastAttachments.current = [];
        setPrompt('');
        setStatusLabel('');
        setBusy(false);
      } else {
        clearLeoUi();
      }
      saveReady.current = true;
    });

    return () => {
      cancelled = true;
    };
  }, [clearLeoUi, session?.id]);

  useEffect(() => {
    const userId = session?.id;
    if (!userId || !saveReady.current || ownerRef.current !== userId) return;
    void leoSessionStore.save(userId, {
      conversationId,
      messages: messages.filter((item) => item.status !== 'streaming' && item.status !== 'sending'),
    });
  }, [conversationId, messages, session?.id]);

  const scrollToEnd = useCallback((animated = true) => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated }));
  }, []);

  const scrollToEndIfPinned = useCallback(
    (animated = true) => {
      if (!pinnedToBottom.current) return;
      scrollToEnd(animated);
    },
    [scrollToEnd],
  );

  const onListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distance = contentSize.height - layoutMeasurement.height - contentOffset.y;
    pinnedToBottom.current = distance < 96;
  }, []);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      setKeyboardVisible(true);
      if (Platform.OS === 'android') {
        setKeyboardInset(
          androidKeyboardAvoidanceInset({
            keyboardHeight: event.endCoordinates.height,
            windowHeightBefore: restingWindowHeight.current,
            windowHeightNow: Dimensions.get('window').height,
          }),
        );
      }
      scrollToEnd(true);
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      setKeyboardVisible(false);
      setKeyboardInset(0);
      restingWindowHeight.current = Dimensions.get('window').height;
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [scrollToEnd]);

  const addAttachmentFromAsset = async (asset: { uri: string; mimeType?: string | null; name?: string | null; base64?: string | null }) => {
    const name = asset.name || asset.uri.split('/').pop() || 'attachment';
    const mime = asset.mimeType || (/\.pdf$/i.test(name) ? 'application/pdf' : 'image/jpeg');
    const dataBase64 = asset.base64 || (await readUriAsBase64(asset.uri));
    if (dataBase64.length > 2_800_000) {
      Alert.alert('Leo', 'Please choose a smaller file (about 2 MB or less).');
      return;
    }
    setAttachments((current) => [{ name, mime, kind: kindFromMime(mime, name), dataBase64 }, ...current].slice(0, 2));
  };

  const pickDocument = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'text/plain', 'image/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets?.[0]) return;
    await addAttachmentFromAsset(result.assets[0]);
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      base64: true,
      quality: 0.7,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    await addAttachmentFromAsset({
      uri: asset.uri,
      mimeType: asset.mimeType,
      name: asset.fileName,
      base64: asset.base64,
    });
  };

  const resetConversation = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    sendingRef.current = false;
    setMessages([]);
    setAttachments([]);
    lastAttachments.current = [];
    setConversationId(newMessageId());
    setPrompt('');
    setStatusLabel('');
    setBusy(false);
  };

  const send = useCallback(
    async (text: string, historyOverride?: ChatMessage[], assistantId?: string) => {
      if (!session) return;
      const trimmed = text.trim();
      if (!canSendLeoMessage({ prompt: trimmed, busy, sending: sendingRef.current })) return;
      sendingRef.current = true;
      if (aiUsage.remaining <= 0) {
        sendingRef.current = false;
        Alert.alert(
          'Daily AI limit reached',
          `You have reached today’s ${dailyAiLimit()} AI generations. Try again after the daily reset at UTC midnight.`,
        );
        return;
      }

      const requestUserId = session.id;
      const history = historyOverride ?? messages;
      const route = classifyRequest(trimmed, {
        preferredDetail: detailLevel,
        history,
        hasAttachments: (attachments.length || lastAttachments.current.length) > 0,
      });
      const files = attachments.length ? attachments : lastAttachments.current;
      const pendingId = assistantId ?? newMessageId();
      const nextMessages = historyOverride
        ? historyOverride.filter((item) => item.id !== pendingId)
        : [
            ...messages,
            {
              id: newMessageId(),
              role: 'user' as const,
              content: trimmed,
              status: 'complete' as const,
            },
          ];
      const pending: ChatMessage = {
        id: pendingId,
        role: 'assistant',
        content: '',
        status: 'streaming',
        detailLevel: route.detailLevel,
        error: route.loadingLabel,
      };

      abortRef.current = null;
      const controller = new AbortController();
      abortRef.current = controller;
      setBusy(true);
      setStatusLabel(route.loadingLabel);
      setPrompt('');
      setAttachments([]);
      if (files.length) lastAttachments.current = files;
      setMessages([...nextMessages.filter((item) => item.id !== pendingId), pending]);
      pinnedToBottom.current = true;
      scrollToEnd(true);

      try {
        const result = await aiService.chat({
          session,
          prompt: trimmed,
          history: nextMessages[nextMessages.length - 1]?.role === 'user' ? nextMessages.slice(0, -1) : nextMessages,
          attachments: files,
          detailLevel,
          conversationId,
          context: studyContext,
          signal: controller.signal,
          onStatus: (label) => {
            if (!shouldApplyLeoResult(requestUserId, ownerRef.current)) return;
            setStatusLabel(label);
          },
          onDelta: (chunk) => {
            if (!shouldApplyLeoResult(requestUserId, ownerRef.current)) return;
            setStatusLabel('');
            setMessages((current) =>
              current.map((item) =>
                item.id === pendingId ? { ...item, content: `${item.content}${chunk}`, status: 'streaming', error: undefined } : item,
              ),
            );
            scrollToEndIfPinned(false);
          },
        });
        if (!shouldApplyLeoResult(requestUserId, ownerRef.current)) return;
        setMessages((current) =>
          current.map((item) =>
            item.id === pendingId
              ? {
                  ...item,
                  content: result.answer || result.text,
                  status: 'complete',
                  responseType: result.responseType,
                  detailLevel: result.detailLevel,
                  grounded: result.grounded,
                  sources: result.sources,
                  artifacts: result.artifacts,
                  generationId: result.id,
                  error: undefined,
                }
              : item,
          ),
        );
        void reloadAi();
      } catch (error) {
        if (!shouldApplyLeoResult(requestUserId, ownerRef.current)) return;
        if (isAbortLikeError(error) && abortRef.current !== controller) return;
        const message = userLeoError(error);
        if (error instanceof ConfigurationError) {
          Alert.alert('Leo is not configured', message);
        }
        setMessages((current) =>
          current.map((item) =>
            item.id === pendingId
              ? { ...item, status: 'error', error: message || "Leo couldn't complete that request. Please try again." }
              : item,
          ),
        );
      } finally {
        sendingRef.current = false;
        if (abortRef.current === controller) abortRef.current = null;
        if (!shouldApplyLeoResult(requestUserId, ownerRef.current)) return;
        setBusy(false);
        setStatusLabel('');
      }
    },
    [aiUsage.remaining, attachments, busy, conversationId, detailLevel, messages, reloadAi, scrollToEnd, scrollToEndIfPinned, session, studyContext],
  );

  const retryLast = () => {
    const retry = conversationForRetry(messages);
    if (!retry.prompt) return;
    void send(retry.prompt, retry.history, retry.assistantMessageId);
  };

  const empty = messages.length === 0;

  return (
    <Screen scroll={false} showBanner={false} contentStyle={styles.screen}>
      <KeyboardAvoidingView
        style={{ flex: 1, paddingBottom: Platform.OS === 'android' ? keyboardInset : 0 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
      >
        <View style={styles.top}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={[styles.title, { color: colors.text }]}>{BRAND.assistant}</Text>
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>{formatDailyAiRemaining(aiUsage.remaining, aiUsage.limit)}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Start a new conversation" onPress={resetConversation} style={styles.iconBtn}>
            <Ionicons name="create-outline" size={20} color={colors.text} />
          </Pressable>
        </View>

        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          style={{ flex: 1 }}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onScroll={onListScroll}
          scrollEventThrottle={16}
          onContentSizeChange={() => scrollToEndIfPinned(true)}
          ListEmptyComponent={
            <View style={styles.hero}>
              <Image source={require('../assets/images/leo-robot.png')} style={styles.robot} />
              <Text style={[styles.hello, { color: colors.text }]}>Hi, I’m Leo.</Text>
              <Text style={{ color: colors.secondaryText, textAlign: 'center', lineHeight: 22 }}>
                Ask naturally. I can explain, simplify, quiz you, research current topics, create diagrams and make PDFs — all in this conversation.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <LeoMessageBubble message={item} onRetry={item.status === 'error' ? retryLast : undefined} />
          )}
        />

        {busy && !messages.some((item) => item.status === 'streaming' && item.content) ? (
          <View style={styles.status}>
            <ActivityIndicator color={colors.accent} />
            <Text style={{ color: colors.secondaryText, flex: 1 }}>{statusLabel || 'Leo is thinking…'}</Text>
          </View>
        ) : null}

        {attachments.length || lastAttachments.current.length ? (
          <View style={styles.attachRow}>
            {(attachments.length ? attachments : lastAttachments.current).map((file) => (
              <View key={file.name} style={[styles.chip, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name={file.kind === 'image' ? 'image-outline' : 'document-outline'} size={14} color={colors.accent} />
                <Text style={{ color: colors.text, fontWeight: '700', maxWidth: 140 }} numberOfLines={1}>
                  {file.name}
                </Text>
              </View>
            ))}
            {attachments.length ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Remove attachments" onPress={() => setAttachments([])}>
                <Text style={{ color: colors.danger, fontWeight: '800' }}>Remove</Text>
              </Pressable>
            ) : (
              <Text style={{ color: colors.mutedText, fontSize: 12 }}>Kept for follow-up questions</Text>
            )}
          </View>
        ) : null}

        <View style={styles.details}>
          {DETAILS.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`${item.label} answers`}
              onPress={() => setDetailLevel(item.id)}
              style={[
                styles.detail,
                { borderColor: colors.border, backgroundColor: detailLevel === item.id ? colors.accentSoft : colors.card },
              ]}
            >
              <Text style={{ color: detailLevel === item.id ? colors.accent : colors.secondaryText, fontWeight: '800' }}>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <BannerAdSlot hidden={keyboardVisible} />
        <View
          style={[
            styles.composer,
            {
              borderColor: colors.border,
              backgroundColor: colors.card,
            },
          ]}
        >
          <Pressable accessibilityRole="button" accessibilityLabel="Attach a study file" onPress={() => void pickDocument()} style={styles.iconBtn}>
            <Ionicons name="attach-outline" size={22} color={colors.accent} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Attach a study photo" onPress={() => void pickImage()} style={styles.iconBtn}>
            <Ionicons name="image-outline" size={20} color={colors.accent} />
          </Pressable>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            placeholder={empty ? 'Ask Leo anything…' : 'Ask a follow-up…'}
            placeholderTextColor={colors.mutedText}
            style={[styles.input, { color: colors.text }]}
            multiline
            editable={!busy}
            textAlignVertical="top"
            underlineColorAndroid="transparent"
            selectionColor={colors.accent}
            autoCorrect
            onSubmitEditing={() => void send(prompt)}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            onPress={() => void send(prompt)}
            disabled={busy || !prompt.trim()}
            style={[styles.send, { backgroundColor: colors.accent, opacity: busy || !prompt.trim() ? 0.5 : 1 }]}
          >
            <Ionicons name="arrow-up" size={18} color="#fff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingBottom: 12 },
  top: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  title: { fontSize: 18, fontWeight: '800' },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  list: { paddingBottom: 12, flexGrow: 1 },
  hero: { alignItems: 'center', marginTop: 24, gap: 8, paddingHorizontal: 12 },
  robot: { width: 96, height: 96, resizeMode: 'contain' },
  hello: { fontSize: 26, fontWeight: '900' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  attachRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, minHeight: 32 },
  details: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  detail: { flex: 1, minHeight: 40, borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 4,
    paddingVertical: 4,
    gap: 2,
  },
  input: { flex: 1, minHeight: 44, maxHeight: 120, paddingVertical: 10, fontSize: 16 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
});
