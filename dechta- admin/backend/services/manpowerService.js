import { storage } from "../storage";
export class ManpowerService {
    async listAll(dateFilter) {
        return await storage.getManpower(dateFilter);
    }
    async create(data) {
        const { skill, experience, category, photoUrl, aadharUrl, panUrl, bankMandateUrl, ...workerData } = data;
        const worker = await storage.createManpower(workerData, {
            skillName: skill,
            experience,
            category,
        });
        // Upsert documents if any doc URLs are provided
        if (photoUrl || aadharUrl || panUrl || bankMandateUrl) {
            await storage.upsertManpowerDocuments(worker.id, {
                photoUrl: photoUrl || null,
                aadharUrl: aadharUrl || null,
                panUrl: panUrl || null,
                bankMandateUrl: bankMandateUrl || null,
            });
        }
        return worker;
    }
    async updateStatus(id, status) {
        return await storage.updateManpowerStatus(id, status);
    }
}
export const manpowerService = new ManpowerService();
