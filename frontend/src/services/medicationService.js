import api from "./api";

export const medicationService = {
  async list(patientId) {
    const { data } = await api.get("/medications", { params: patientId ? { patient_id: patientId } : {} });
    return data;
  },
  async get(id) {
    const { data } = await api.get(`/medications/${id}`);
    return data;
  },
  async create(payload) {
    const { data } = await api.post("/medications", payload);
    return data;
  },
  async update(id, payload) {
    const { data } = await api.put(`/medications/${id}`, payload);
    return data;
  },
  async remove(id) {
    const { data } = await api.delete(`/medications/${id}`);
    return data;
  },
  async uploadImage(id, file) {
    const formData = new FormData();
    formData.append("file", file);
    const { data } = await api.post(`/medications/${id}/image`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
  async getScheduleVersions(id) {
    const { data } = await api.get(`/medications/${id}/schedule-versions`);
    return data;
  },
};

export const scheduleService = {
  async list(patientId) {
    const { data } = await api.get("/schedules", { params: patientId ? { patient_id: patientId } : {} });
    return data;
  },
  async create(payload) {
    const { data } = await api.post("/schedules", payload);
    return data;
  },
  async update(id, payload) {
    const { data } = await api.put(`/schedules/${id}`, payload);
    return data;
  },
  async remove(id) {
    const { data } = await api.delete(`/schedules/${id}`);
    return data;
  },
};

export const doseService = {
  async markTaken(doseId, payload) {
    const { data } = await api.post(`/doses/${doseId || "new"}/taken`, payload);
    return data;
  },
  async markMissed(doseId, payload) {
    const { data } = await api.post(`/doses/${doseId || "new"}/missed`, payload);
    return data;
  },
  async snooze(doseId, payload) {
    const { data } = await api.post(`/doses/${doseId || "new"}/snooze`, payload);
    return data;
  },
  async history(patientId, days = 35) {
    const { data } = await api.get("/adherence/history", { params: { ...(patientId ? { patient_id: patientId } : {}), days } });
    return data;
  },
  async analytics(patientId, days = 365) {
    const { data } = await api.get("/adherence/analytics", { params: { ...(patientId ? { patient_id: patientId } : {}), days } });
    return data;
  },
};

export const prescriptionService = {
  async list(patientId) {
    const { data } = await api.get("/prescriptions", { params: patientId ? { patient_id: patientId } : {} });
    return data;
  },
  async upload(file, verificationStatus = "pending", patientId = null) {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("verification_status", verificationStatus);
    if (patientId) formData.append("patient_id", patientId);
    const { data } = await api.post("/prescriptions/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
  async recognize(prescriptionId) {
    const { data } = await api.post("/prescriptions/recognize", { prescription_id: prescriptionId });
    return data;
  },
  async updateStatus(id, verification_status) {
    const { data } = await api.put(`/prescriptions/${id}`, { verification_status });
    return data;
  },
  async remove(id) {
    const { data } = await api.delete(`/prescriptions/${id}`);
    return data;
  },
};

export const refillService = {
  async predictions(patientId) {
    const { data } = await api.get("/refills/predictions", { params: patientId ? { patient_id: patientId } : {} });
    return data;
  },
  async updateStock(payload) {
    const { data } = await api.post("/refills/update-stock", payload);
    return data;
  },
  async history(patientId) {
    const { data } = await api.get("/refills/history", { params: patientId ? { patient_id: patientId } : {} });
    return data;
  },
};
