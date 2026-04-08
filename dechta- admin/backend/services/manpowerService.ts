import { storage } from "../storage";
import { type InsertManpower } from "../shared/schema";

export class ManpowerService {
    async listAll(dateFilter?: { startDate?: Date; endDate?: Date }) {
        return await storage.getManpower(dateFilter);
    }

    async create(data: any) {
        const { skill, experience, category, photoUrl, aadharUrl, panUrl, bankMandateUrl, ...workerData } = data;
        const worker = await storage.createManpower(workerData as InsertManpower, {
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

    async updateStatus(id: string, status: string) {
        return await storage.updateManpowerStatus(id, status);
    }
}

export const manpowerService = new ManpowerService();
