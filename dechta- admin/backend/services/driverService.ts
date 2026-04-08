import { storage } from "../storage";
import { type InsertDriver } from "../shared/schema";

export class DriverService {
    async listAll() {
        return await storage.getDrivers();
    }

    async create(data: any) {
        const { aadharUrl, addressProofUrl, rcBookUrl, licenseUrl, photoUrl: docPhotoUrl, ...driverData } = data;
        const driver = await storage.createDriver(driverData as InsertDriver);
        // Upsert driver documents if any doc URLs are provided
        if (aadharUrl || addressProofUrl || rcBookUrl || licenseUrl || docPhotoUrl) {
            await storage.upsertDriverDocuments(driver.id, {
                photoUrl: docPhotoUrl || null,
                aadharUrl: aadharUrl || null,
                addressProofUrl: addressProofUrl || null,
                rcBookUrl: rcBookUrl || null,
                licenseUrl: licenseUrl || null,
            });
        }
        return driver;
    }

    async updateStatus(id: number, status: string) {
        return await storage.updateDriverStatus(id, status);
    }
}

export const driverService = new DriverService();
