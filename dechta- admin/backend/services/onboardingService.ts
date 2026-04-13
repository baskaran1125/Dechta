import { storage } from "../storage";
import { pool } from "../db";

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
    if (data.email) {
      const existing = await storage.getUserByEmail(data.email);
      if (existing) throw new Error("Email already exists");
    }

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

    const phone = String(userData.phone || "").trim() || `9${String(Date.now()).slice(-9)}`;
    const ownerName = String(userData.ownerName || userData.name || "Vendor").trim();
    const businessName = String(userData.name || userData.businessType || "Vendor Business").trim();

    const userRes = await pool.query(
      `
        INSERT INTO users (phone_number, email, password_hash, user_type, status, is_verified, is_approved, profile_complete)
        VALUES ($1, $2, $3, 'vendor', 'active', true, false, true)
        ON CONFLICT (phone_number)
        DO UPDATE SET
          email = COALESCE(EXCLUDED.email, users.email),
          password_hash = COALESCE(EXCLUDED.password_hash, users.password_hash)
        RETURNING id, phone_number, email, created_at
      `,
      [phone, userData.email || null, userData.password || null]
    );
    const userId = Number(userRes.rows[0].id);

    const profileRes = await pool.query(
      `
        INSERT INTO vendor_profiles (
          user_id,
          business_name,
          owner_name,
          business_address,
          warehouse_address,
          google_maps_location,
          business_type,
          years_of_experience,
          whatsapp_number,
          gst_number,
          verification_status,
          rejection_reason
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending', NULL)
        ON CONFLICT (user_id)
        DO UPDATE SET
          business_name = EXCLUDED.business_name,
          owner_name = EXCLUDED.owner_name,
          business_address = EXCLUDED.business_address,
          warehouse_address = EXCLUDED.warehouse_address,
          google_maps_location = EXCLUDED.google_maps_location,
          business_type = EXCLUDED.business_type,
          years_of_experience = EXCLUDED.years_of_experience,
          whatsapp_number = EXCLUDED.whatsapp_number,
          gst_number = COALESCE(EXCLUDED.gst_number, vendor_profiles.gst_number),
          verification_status = 'pending',
          updated_at = NOW()
        RETURNING id, user_id, business_name, owner_name, verification_status, created_at
      `,
      [
        userId,
        businessName,
        ownerName,
        userData.businessAddress || null,
        userData.warehouseAddress || null,
        userData.googleMapsLocation || null,
        userData.businessType || null,
        userData.yearsOfBusinessExperience ? Number(userData.yearsOfBusinessExperience) : null,
        userData.whatsappNumber || null,
        gstNumber || null,
      ]
    );

    const docRows: Array<{ type: string; url?: string | null }> = [
      { type: "gst", url: gstUrl || gstCertificateUrl },
      { type: "pan", url: panUrl || panImageUrl },
      { type: "aadhar", url: aadharUrl },
      { type: "bank_proof", url: cancelledChequeUrl || passbookCancelledChequeUrl },
      { type: "business_license", url: businessLicenseUrl || shopLicenseUrl || registrationCertificateUrl },
    ];

    for (const doc of docRows) {
      if (!doc.url) continue;
      await pool.query(
        `
          INSERT INTO user_documents (user_id, document_type, document_url, status)
          VALUES ($1, $2, $3, 'pending')
        `,
        [userId, doc.type, doc.url]
      );
    }

    if (bankAccountDetails) {
      await pool.query(
        `
          INSERT INTO app_settings (key, value, value_type, description)
          VALUES ($1, $2, 'string', 'Vendor bank details (temporary compatibility)')
          ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
        `,
        [`vendor_bank_${userId}`, bankAccountDetails]
      ).catch(() => {});
    }

    const profile = profileRes.rows[0];
    return {
      id: Number(profile.id),
      userId,
      businessName: profile.business_name,
      ownerName: profile.owner_name,
      phone,
      email: userData.email || null,
      verificationStatus: profile.verification_status || "pending",
      createdAt: profile.created_at,
    };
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

  // Drivers
  async getPendingDrivers() {
    await pool.query(`ALTER TABLE driver_profiles ADD COLUMN IF NOT EXISTS is_approved BOOLEAN DEFAULT FALSE`).catch(() => ({ rows: [] as any[] }));

    const result = await pool.query(
      `
        SELECT
          dp.id,
          COALESCE(dp.full_name, u.email, 'Driver #' || dp.id::text) AS full_name,
          COALESCE(u.phone_number, '') AS phone,
          u.email,
          COALESCE(dp.license_number, NULL) AS license_number,
          COALESCE(dp.vehicle_type, NULL) AS vehicle_type,
          COALESCE(dp.vehicle_number, NULL) AS vehicle_number,
          COALESCE(dp.preferred_zone, NULL) AS location,
          COALESCE(dp.is_approved, u.is_approved, false) AS is_approved,
          CASE WHEN COALESCE(u.status::text, 'active') IN ('suspended','banned') THEN true ELSE false END AS is_rejected,
          NULL::text AS rejection_reason,
          COALESCE(dp.created_at, u.created_at, NOW()) AS created_at
        FROM driver_profiles dp
        INNER JOIN users u ON u.id = dp.user_id
        ORDER BY dp.created_at DESC NULLS LAST, dp.id DESC
      `
    ).catch(() => ({ rows: [] as any[] }));

    return (result.rows || [])
      .filter((r: any) => !r.is_approved && !r.is_rejected)
      .map((r: any) => ({
        id: Number(r.id),
        fullName: r.full_name,
        phone: r.phone,
        email: r.email || null,
        licenseNumber: r.license_number,
        vehicleType: r.vehicle_type,
        vehicleNumber: r.vehicle_number,
        location: r.location,
        isApproved: !!r.is_approved,
        isRejected: !!r.is_rejected,
        verificationStatus: 'pending',
        rejectionReason: r.rejection_reason || null,
        createdAt: r.created_at || null,
      }));
  }

  async getAllDrivers() {
    await pool.query(`ALTER TABLE driver_profiles ADD COLUMN IF NOT EXISTS is_approved BOOLEAN DEFAULT FALSE`).catch(() => ({ rows: [] as any[] }));

    const result = await pool.query(
      `
        SELECT
          dp.id,
          COALESCE(dp.full_name, u.email, 'Driver #' || dp.id::text) AS full_name,
          COALESCE(u.phone_number, '') AS phone,
          u.email,
          COALESCE(dp.license_number, NULL) AS license_number,
          COALESCE(dp.vehicle_type, NULL) AS vehicle_type,
          COALESCE(dp.vehicle_number, NULL) AS vehicle_number,
          COALESCE(dp.preferred_zone, NULL) AS location,
          COALESCE(dp.is_approved, u.is_approved, false) AS is_approved,
          CASE WHEN COALESCE(u.status::text, 'active') IN ('suspended','banned') THEN true ELSE false END AS is_rejected,
          NULL::text AS rejection_reason,
          COALESCE(dp.created_at, u.created_at, NOW()) AS created_at
        FROM driver_profiles dp
        INNER JOIN users u ON u.id = dp.user_id
        ORDER BY dp.created_at DESC NULLS LAST, dp.id DESC
      `
    ).catch(() => ({ rows: [] as any[] }));

    return (result.rows || []).map((r: any) => ({
      id: Number(r.id),
      fullName: r.full_name,
      phone: r.phone,
      email: r.email || null,
      licenseNumber: r.license_number,
      vehicleType: r.vehicle_type,
      vehicleNumber: r.vehicle_number,
      location: r.location,
      isApproved: !!r.is_approved,
      isRejected: !!r.is_rejected,
      verificationStatus: r.is_approved ? 'verified' : (r.is_rejected ? 'rejected' : 'pending'),
      rejectionReason: r.rejection_reason || null,
      createdAt: r.created_at || null,
    }));
  }

  async getDriverDocuments(driverId: number) {
    const [profile] = (await pool.query(
      `SELECT user_id FROM driver_profiles WHERE id = $1 LIMIT 1`,
      [driverId]
    ).catch(() => ({ rows: [] as any[] }))).rows;

    const legacy = await storage.getDriverDocuments(driverId);

    if (!profile?.user_id) {
      return legacy || {};
    }

    const docsRows = (await pool.query(
      `SELECT document_type, document_url FROM user_documents WHERE user_id = $1`,
      [profile.user_id]
    ).catch(() => ({ rows: [] as any[] }))).rows;

    const map = new Map<string, string>();
    for (const row of docsRows || []) {
      if (row.document_type && row.document_url) {
        map.set(String(row.document_type).toLowerCase(), row.document_url);
      }
    }

    return {
      ...(legacy || {}),
      photoUrl: legacy?.photoUrl || map.get('photo') || null,
      aadharUrl: legacy?.aadharUrl || map.get('aadhar') || null,
      addressProofUrl: legacy?.addressProofUrl || map.get('address_proof') || null,
      rcBookUrl: legacy?.rcBookUrl || map.get('rc_book') || map.get('vehicle_rc') || null,
      licenseUrl: legacy?.licenseUrl || map.get('license') || map.get('driving_license') || null,
    };
  }

  async verifyDriver(id: number) {
    await pool.query(`ALTER TABLE driver_profiles ADD COLUMN IF NOT EXISTS is_approved BOOLEAN DEFAULT FALSE`).catch(() => ({ rows: [] as any[] }));

    await pool.query(
      `
        UPDATE users u
        SET is_approved = true,
            status = 'active'
        FROM driver_profiles dp
        WHERE dp.id = $1 AND dp.user_id = u.id
      `,
      [id]
    ).catch(() => {});

    await pool.query(`UPDATE driver_profiles SET is_approved = true WHERE id = $1`, [id]).catch(() => ({ rows: [] as any[] }));

    const rows = await this.getAllDrivers();
    return rows.find((r: any) => Number(r.id) === Number(id)) || null;
  }

  async rejectDriver(id: number, reason: string) {
    await pool.query(`ALTER TABLE driver_profiles ADD COLUMN IF NOT EXISTS is_approved BOOLEAN DEFAULT FALSE`).catch(() => ({ rows: [] as any[] }));

    await pool.query(
      `
        UPDATE users u
        SET is_approved = false,
            status = 'suspended'
        FROM driver_profiles dp
        WHERE dp.id = $1 AND dp.user_id = u.id
      `,
      [id]
    ).catch(() => {});

    await pool.query(`UPDATE driver_profiles SET is_approved = false WHERE id = $1`, [id]).catch(() => ({ rows: [] as any[] }));

    const rows = await this.getAllDrivers();
    return rows.find((r: any) => Number(r.id) === Number(id)) || null;
  }
}

export const onboardingService = new OnboardingService();
