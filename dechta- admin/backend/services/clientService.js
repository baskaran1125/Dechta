import { storage } from "../storage";
export class ClientService {
    async listAll(dateFilter) {
        return await storage.getClients(dateFilter);
    }
    async create(data) {
        return await storage.createClient(data);
    }
}
export const clientService = new ClientService();
