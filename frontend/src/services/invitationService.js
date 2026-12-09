import api from "./api";

export const invitationService = {
  async getMeta() {
    const { data } = await api.get("/invitations/meta");
    return data;
  },
  async list() {
    const { data } = await api.get("/invitations");
    return data;
  },
  async create(payload) {
    const { data } = await api.post("/invitations", payload);
    return data;
  },
  async preview(token) {
    const { data } = await api.get("/invitations/preview", { params: { token } });
    return data;
  },
  async acceptByToken(token) {
    const { data } = await api.post("/invitations/accept", { token });
    return data;
  },
  async rejectByToken(token) {
    const { data } = await api.post("/invitations/reject", { token });
    return data;
  },
  async acceptById(id) {
    const { data } = await api.post(`/invitations/${id}/accept`);
    return data;
  },
  async rejectById(id) {
    const { data } = await api.post(`/invitations/${id}/reject`);
    return data;
  },
  async cancel(id) {
    const { data } = await api.post(`/invitations/${id}/cancel`);
    return data;
  },
  async resend(id) {
    const { data } = await api.post(`/invitations/${id}/resend`);
    return data;
  },
};
