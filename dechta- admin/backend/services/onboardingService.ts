import { storage } from "../storage";
import type { InsertUser } from "../shared/schema";

export class OnboardingService {
  // Create vendor (admin onboarding)
  async createVendor(data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    ownerName?: string;
    whatsappNumber?: string;
    businessAddress?: string;
    warehouseAddress?: string;
    googleMapsLocation?: string;
    yearsOfBusinessExperience?: string;
    businessType?: string;
    gstNumber?: string;
    panNumber?: string;
    udyamRegistrationNumber?: string;
    bankAccountDetails?: string;
    gstUrl?: string;
    panUrl?: string;
    aadharUrl?: string;
    cancelledChequeUrl?: string;
    gstCertificateUrl?: string;
    shopLicenseUrl?: string;
    businessLicenseUrl?: string;
    panImageUrl?: string;
    registrationCertificateUrl?: string;
    passbookCancelledChequeUrl?: string;
  }) {
    const existing = await storage.getUserByEmail(data.email);
    if (existing) throw new Error("Email already exists");

    const {
      gstNumber,
      panNumber,
      udyamRegistrationNumber,
      bankAccountDetails,
      gstUrl,
      panUrl,
      aadharUrl,
      cancelledChequeUrl,
      gstCertificateUrl,
      shopLicenseUrl,
      businessLicenseUrl,
      panImageUrl,
      registrationCertificateUrl,
      passbookCancelledChequeUrl,
      ...userData
    } = data;

    const vendor = await storage.createUser({
      ...userData,
      role: 'vendor',
      verificationStatus: 'pending',
    } as InsertUser);

    if (
      gstNumber ||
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
      passbookCancelledChequeUrl
    ) {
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
      } as any);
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

  async getVendorDocuments(vendorId: number) {
    return await storage.getVendorDocuments(vendorId);
  }

  async verifyVendor(id: number) {
    return await storage.verifyVendor(id);
  }

  async rejectVendor(id: number, reason: string) {
    return await storage.rejectVendor(id, reason);
  }

  // Manpower
  async getPendingManpower() {
    return await storage.getPendingManpower();
  }

  async getAllManpower() {
    return await storage.getAllManpowerWithStatus();
  }

  async getManpowerDocuments(workerId: string) {
    return await storage.getManpowerDocuments(workerId);
  }

  async verifyManpowerWorker(id: string) {
    return await storage.verifyManpowerWorker(id);
  }

  async rejectManpowerWorker(id: string, reason: string) {
    return await storage.rejectManpowerWorker(id, reason);
  }
}

export const onboardingService = new OnboardingService();
