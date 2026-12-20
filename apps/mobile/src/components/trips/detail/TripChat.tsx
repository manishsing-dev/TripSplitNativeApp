import React from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { useTheme } from '../../../providers/ThemeProvider';
import { generateUUID } from '../../../utils/uuid';
import { useTripChat } from './useTripChat';

export function TripChat({ tripId }: { tripId: string }) {
  const theme = useTheme();
  const chat = useTripChat(tripId, generateUUID);
  const text = { color: theme.colors.textPrimary };
  const action = { color: theme.colors.primary, paddingVertical: 14 };
  return (
    <View style={{ padding: 16, gap: 10 }}>
      <Text
        accessibilityRole="header"
        style={[text, { fontSize: 20, fontWeight: '700' }]}
      >
        Trip chat
      </Text>
      <Pressable
        accessibilityRole="button"
        disabled={chat.busy}
        onPress={() => void chat.load()}
      >
        <Text style={action}>{chat.busy ? 'Updating…' : 'Refresh'}</Text>
      </Pressable>
      {!!chat.error && (
        <Text accessibilityRole="alert" style={text}>
          {chat.error}
        </Text>
      )}
      {!!chat.cursor && (
        <Pressable
          accessibilityRole="button"
          disabled={chat.busy}
          onPress={() => void chat.load(chat.cursor!)}
        >
          <Text style={action}>Earlier messages</Text>
        </Pressable>
      )}
      {chat.session && !chat.busy && !chat.messages.length && (
        <Text style={text}>No messages yet.</Text>
      )}
      {chat.messages.map(message => (
        <View
          key={message.id}
          style={{
            padding: 12,
            borderRadius: 12,
            backgroundColor: theme.colors.surfaceElevated,
          }}
        >
          <Text style={[text, { fontWeight: '600' }]}>
            {message.authorUid === chat.session?.uid ? 'You' : message.author}
          </Text>
          <Text style={{ color: theme.colors.textSecondary }}>
            {new Date(message.createdAt).toLocaleString()}
          </Text>
          <Text selectable style={text}>
            {message.text ?? 'Message removed'}
          </Text>
        </View>
      ))}
      {chat.session?.canSend ? (
        <View>
          <TextInput
            multiline
            maxLength={2000}
            editable={!chat.busy}
            accessibilityLabel="Message trip members"
            style={[
              text,
              {
                minHeight: 54,
                padding: 12,
                borderWidth: 1,
                borderRadius: 12,
                borderColor: theme.colors.textSecondary,
              },
            ]}
            placeholder="Message trip members"
            placeholderTextColor={theme.colors.textSecondary}
            value={chat.draft}
            onChangeText={chat.setDraft}
          />
          <Pressable
            accessibilityRole="button"
            disabled={chat.busy || !chat.draft.trim()}
            onPress={() => void chat.send()}
          >
            <Text style={action}>Send</Text>
          </Pressable>
        </View>
      ) : (
        chat.session && <Text style={text}>Read-only access</Text>
      )}
    </View>
  );
}
