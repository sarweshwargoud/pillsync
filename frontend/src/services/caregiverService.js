import api from "./api";

export const caregiverService = {
  async getDashboard(days = 14) {
    const { data } = await api.get("/caregivers/dashboard", { params: { days } });
    return data;
  },
  async getPatients(days = 14) {
    const { data } = await api.get("/caregivers/patients", { params: { days } });
    return data;
  },
  async getPatientDetail(patientId, days = 35) {
    const { data } = await api.get(`/caregivers/patients/${patientId}`, { params: { days } });
    return data;
  },
  async assignPatient(payload) {
    const { data } = await api.post("/caregivers/assignments", payload);
    return data;
  },
  async removeAssignment(id) {
    const { data } = await api.delete(`/caregivers/assignments/${id}`);
    return data;
  },
  async getSummary() {
    const { data } = await api.get("/caregivers/summary");
    return data;
  },
  async askAssistant(question, chatId, previousQuestions) {
    const { data } = await api.post("/caregivers/assistant", { question, chat_id: chatId, previous_questions: previousQuestions });
    return data;
  },
  async listPermissions() {
    const { data } = await api.get("/caregivers/permissions");
    return data;
  },
  async assignPatientByEmail(payload) {
    const { data } = await api.post("/caregivers/patients/assign-by-email", payload);
    return data;
  },
  async invitePatient(payload) {
    const { data } = await api.post("/caregivers/patients/invite", payload);
    return data;
  },
  async previewInvite(token) {
    const { data } = await api.get("/caregivers/invite-preview", { params: { token } });
    return data;
  },
  async acceptInvite(token) {
    const { data } = await api.post("/caregivers/accept-invite", { token });
    return data;
  },
};

export const notificationService = {
  async list() {
    const { data } = await api.get("/notifications");
    return data;
  },
  async markRead(id, is_read = true) {
    const { data } = await api.put(`/notifications/${id}/read`, { is_read });
    return data;
  },
  async markAllRead() {
    const { data } = await api.put("/notifications/read-all");
    return data;
  },
  async remove(id) {
    const { data } = await api.delete(`/notifications/${id}`);
    return data;
  },
  async getPreferences() {
    const { data } = await api.get("/notifications/preferences");
    return data;
  },
  async updatePreferences(patch) {
    const { data } = await api.put("/notifications/preferences", patch);
    return data;
  },
};

export const adminService = {
  async getDashboard() {
    const { data } = await api.get("/admin/dashboard");
    return data;
  },
  async getAnalytics() {
    const { data } = await api.get("/admin/analytics");
    return data;
  },
  async listUsers() {
    const { data } = await api.get("/admin/users");
    return data;
  },
  async updateUser(id, payload) {
    const { data } = await api.put(`/admin/users/${id}`, payload);
    return data;
  },
  async listAssignments() {
    const { data } = await api.get("/admin/assignments");
    return data;
  },
  async listAuditLogs(limit = 500) {
    const { data } = await api.get("/admin/audit-logs", { params: { limit } });
    return data;
  },
  async getSettings() {
    const { data } = await api.get("/admin/settings");
    return data;
  },
  async updateSettings(payload) {
    const { data } = await api.put("/admin/settings", payload);
    return data;
  },
  async listDeliveries() {
    const { data } = await api.get("/admin/deliveries");
    return data;
  },
  async getChannels() {
    const { data } = await api.get("/admin/channels");
    return data;
  },
  async getLanguageServices() {
    const { data } = await api.get("/admin/language-services");
    return data;
  },
};
