import { storage } from "../storage";
export class DriverService {
    async listAll() {
        return await storage.getDrivers();
    }
    async create(data) {
        const { aadharUrl, addressProofUrl, rcBookUrl, licenseUrl, photoUrl: docPhotoUrl, ...driverData } = data;
        const driver = await storage.createDriver(driverData);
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
    async updateStatus(id, status) {
        return await storage.updateDriverStatus(id, status);
    }
}
export const driverService = new DriverService();
