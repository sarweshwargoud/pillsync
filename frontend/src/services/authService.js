import api from "./api";

export const authService = {
  async getOptions() {
    const { data } = await api.get("/auth/config");
    return data;
  },
  async login(payload) {
    const { data } = await api.post("/auth/login", payload);
    return data;
  },
  async register(payload) {
    const { data } = await api.post("/auth/register", payload);
    return data;
  },
  async getGoogleConfig() {
    const { data } = await api.get("/auth/google/config");
    return data;
  },
  async getGoogleUrl(params) {
    const { data } = await api.get("/auth/google/url", { params });
    return data;
  },
  async exchangeGoogleCode(payload) {
    const { data } = await api.post("/auth/google/exchange", payload);
    return data;
  },
  async me() {
    const { data } = await api.get("/auth/me");
    return data;
  },
  async logout() {
    const { data } = await api.post("/auth/logout");
    return data;
  },
  async setupDemo(timezone) {
    const { data } = await api.post("/auth/demo", { timezone });
    return data;
  },
  async changePassword(payload) {
    const { data } = await api.post("/auth/change-password", payload);
    return data;
  },
  async resendVerification(email, role) {
    await api.post("/auth/resend", { email, role });
  },
  async forgotPassword(email) {
    const { data } = await api.post("/auth/forgot-password", { email });
    return data;
  },
  async resetPassword(token, new_password) {
    const { data } = await api.post("/auth/reset-password", { token, new_password });
    return data;
  },
  async updateProfile(payload) {
    const { data } = await api.put("/users/me", payload);
    return data;
  },
};
