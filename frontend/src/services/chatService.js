import api from "@/services/api";

export const chatService = {
  async list(role) {
    const { data } = await api.get(`/assistant/chats/${role}`);
    return data.map(({ turns, ...chat }) => ({
      ...chat,
      messages: turns.flatMap((turn) => [
        { role: "user", content: turn.question },
        { role: "assistant", content: turn.reply, language: turn.language, spokenText: turn.spoken_text },
      ]),
    }));
  },
  rename: (role, id, title) => api.patch(`/assistant/chats/${role}/${id}`, { title }),
  remove: (role, id) => api.delete(`/assistant/chats/${role}/${id}`),
  async synthesize(text, language, elevenlabs, signal) {
    const { data } = await api.post("/voice/tts", { text, language, elevenlabs }, { signal });
    return data;
  },
};
