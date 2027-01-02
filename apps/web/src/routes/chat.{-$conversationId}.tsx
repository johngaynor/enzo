import { IdSchema } from "@enzo/shared";
import { createFileRoute, isNotFound, notFound } from "@tanstack/react-router";
import { chatStatusQueries } from "../api/chatStatus.ts";
import { conversationQueries } from "../api/conversations.ts";
import { orNotFound } from "../api/http.ts";
import { settingQueries } from "../api/settings.ts";
import { ChatScreen } from "../screens/ChatScreen.tsx";

export const Route = createFileRoute("/chat/{-$conversationId}")({
  params: {
    parse: ({ conversationId }) => {
      if (conversationId === undefined) {
        return { conversationId: undefined };
      }
      const id = IdSchema.safeParse(Number(conversationId));
      if (!id.success) {
        throw notFound();
      }
      return { conversationId: id.data };
    },
    stringify: ({ conversationId }) => ({
      conversationId: conversationId === undefined ? undefined : String(conversationId),
    }),
  },
  staticData: { navigationItem: "chat" },
  // A link runs this too as the pointer comes over it, so it changes nothing that shows.
  loader: async ({ context: { queryClient, chat }, params: { conversationId } }) => {
    const always = Promise.all([
      queryClient.query({ ...conversationQueries.list(), staleTime: "static" }),
      queryClient.query({ ...chatStatusQueries.current(), staleTime: "static" }),
      // Whether the AI is on, which decides between the box and a note.
      queryClient.query({ ...settingQueries.list(), staleTime: "static" }),
    ]);
    // The live conversation has what its turns show, also while the server doesn't yet.
    if (conversationId === undefined || chat.live().id === conversationId) {
      await always;
      return;
    }
    try {
      await Promise.all([
        always,
        orNotFound(queryClient.query(conversationQueries.detail(conversationId))),
      ]);
    } catch (error) {
      if (isNotFound(error)) {
        // The navigation would lead here again.
        chat.forget(conversationId);
      }
      throw error;
    }
  },
  component: ChatScreen,
});
