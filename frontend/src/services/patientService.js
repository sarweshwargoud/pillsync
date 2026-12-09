import api from "./api";

export const patientService = {
  async getDashboard(days = 35) {
    const { data } = await api.get("/patients/dashboard", { params: { days } });
    return data;
  },
  async getProfile() {
    const { data } = await api.get("/patients/profile");
    return data;
  },
  async updateProfile(payload) {
    const { data } = await api.put("/patients/profile", payload);
    return data;
  },
  async getCaregivers(includeRemoved = false) {
    const { data } = await api.get("/patients/caregivers", {
      params: includeRemoved ? { include_removed: true } : {},
    });
    return data;
  },
  async updateCaregiver(assignmentId, payload) {
    const { data } = await api.put(`/patients/caregivers/${assignmentId}`, payload);
    return data;
  },
  async updateCaregiverPermissions(assignmentId, payload) {
    const { data } = await api.patch(`/patients/caregivers/${assignmentId}/permissions`, payload);
    return data;
  },
  async askAssistant(messages) {
    const { data } = await api.post("/analytics/assistant", { messages });
    return data;
  },
  async getPreferences() {
    const { data } = await api.get("/patients/preferences");
    return data;
  },
  async updatePreferences(payload) {
    const { data } = await api.put("/patients/preferences", payload);
    return data;
  },
  async listConsents() {
    const { data } = await api.get("/patients/consents");
    return data;
  },
  async updateConsent(payload) {
    const { data } = await api.post("/patients/consents", payload);
    return data;
  },
  async voiceInteract(payload) {
    const { data } = await api.post("/voice/interact", payload);
    return data;
  },
  async getVoiceHistory(limit = 20) {
    const { data } = await api.get("/voice/history", { params: { limit } });
    return data;
  },
  async getLanguagesStatus() {
    const { data } = await api.get("/languages");
    return data;
  },
};
