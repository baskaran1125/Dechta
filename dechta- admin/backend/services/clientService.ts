import { storage } from "../storage";
import { type InsertClient } from "../shared/schema";

export class ClientService {
    async listAll(dateFilter?: { startDate?: Date; endDate?: Date }) {
        return await storage.getClients(dateFilter);
    }

    async create(data: InsertClient) {
        return await storage.createClient(data);
    }
}

export const clientService = new ClientService();
