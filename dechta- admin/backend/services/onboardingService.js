import { storage } from "../storage";
export class OnboardingService {
    // Create vendor (admin onboarding)
    async createVendor(data) {
        const existing = await storage.getUserByEmail(data.email);
        if (existing)
            throw new Error("Email already exists");
        const { gstNumber, panNumber, udyamRegistrationNumber, bankAccountDetails, gstUrl, panUrl, aadharUrl, cancelledChequeUrl, gstCertificateUrl, shopLicenseUrl, businessLicenseUrl, panImageUrl, registrationCertificateUrl, passbookCancelledChequeUrl, ...userData } = data;
        const vendor = await storage.createUser({
            ...userData,
            role: 'vendor',
            verificationStatus: 'pending',
        });
        if (gstNumber ||
            panNumber ||
            udyamRegistrationNumber ||
            bankAccountDetails ||
            gstUrl ||
            panUrl ||
            aadharUrl ||
            cancelledChequeUrl ||
            gstCertificateUrl ||
            shopLicenseUrl ||
            businessLicenseUrl ||
            panImageUrl ||
            registrationCertificateUrl ||
            passbookCancelledChequeUrl) {
            await storage.upsertVendorDocuments(vendor.id, {
                gstNumber: gstNumber || null,
                panNumber: panNumber || null,
                udyamRegistrationNumber: udyamRegistrationNumber || null,
                bankAccountDetails: bankAccountDetails || null,
                gstUrl: gstUrl || null,
                panUrl: panUrl || null,
                aadharUrl: aadharUrl || null,
                cancelledChequeUrl: cancelledChequeUrl || null,
                gstCertificateUrl: gstCertificateUrl || null,
                shopLicenseUrl: shopLicenseUrl || null,
                businessLicenseUrl: businessLicenseUrl || null,
                panImageUrl: panImageUrl || null,
                registrationCertificateUrl: registrationCertificateUrl || null,
                passbookCancelledChequeUrl: passbookCancelledChequeUrl || null,
            });
        }
        return vendor;
    }
    // Vendors
    async getPendingVendors() {
        return await storage.getPendingVendors();
    }
    async getAllVendors() {
        return await storage.getAllVendorsWithStatus();
    }
    async getVendorDocuments(vendorId) {
        return await storage.getVendorDocuments(vendorId);
    }
    async verifyVendor(id) {
        return await storage.verifyVendor(id);
    }
    async rejectVendor(id, reason) {
        return await storage.rejectVendor(id, reason);
    }
    // Manpower
    async getPendingManpower() {
        return await storage.getPendingManpower();
    }
    async getAllManpower() {
        return await storage.getAllManpowerWithStatus();
    }
    async getManpowerDocuments(workerId) {
        return await storage.getManpowerDocuments(workerId);
    }
    async verifyManpowerWorker(id) {
        return await storage.verifyManpowerWorker(id);
    }
    async rejectManpowerWorker(id, reason) {
        return await storage.rejectManpowerWorker(id, reason);
    }
}
export const onboardingService = new OnboardingService();
