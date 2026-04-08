// src/controllers/driverController.js
const db = require('../config/database');
const { uploadFile } = require('../services/uploadService');
const { pushNotification } = require('../services/socketService');

// ──────────────────────────────────────────────────────────────
// GET /api/driver/profile
// FIX: single JOIN replaces 5 sequential queries; wrapped in try/catch
// ──────────────────────────────────────────────────────────────
async function getProfile(request, reply) {
  const driverId = request.driver.id;

  try {
    const result = await db.query(
      `SELECT
         dp.*,
         ds.total_earnings, ds.total_orders_completed, ds.weekly_orders_completed,
         ds.weekly_earnings, ds.rating, ds.total_distance_km,
         dv.vehicle_type, dv.model_id, dv.model_name, dv.weight_capacity,
         dv.dimensions, dv.body_type, dv.registration_number, dv.is_active AS vehicle_verified,
         db2.account_holder_name, db2.account_number, db2.ifsc_code, db2.is_verified AS bank_verified,
         dd.aadhar_url, dd.pan_url, dd.license_url, dd.rc_url, dd.verification_status,
         dw.balance, dw.outstanding_dues
       FROM driver_profiles dp
       LEFT JOIN driver_stats         ds  ON ds.driver_id  = dp.id
       LEFT JOIN driver_vehicles      dv  ON dv.driver_id  = dp.id
       LEFT JOIN driver_bank_accounts db2 ON db2.driver_id = dp.id
       LEFT JOIN driver_documentss    dd  ON dd.driver_id  = dp.id
       LEFT JOIN driver_wallets       dw  ON dw.driver_id  = dp.id
       WHERE dp.id = $1`,
      [driverId]
    );

    const row = result.rows[0];
    if (!row) {
      return reply.code(404).send({ success: false, message: 'Profile not found' });
    }

    // Shape the response — profile screen expects these separate objects
    return reply.send({
      success: true,
      data: {
        profile: {
          id:                row.id,
          mobile_number:     row.mobile_number,
          driver_id:         row.driver_id,
          full_name:         row.full_name,
          dob:               row.dob,
          blood_group:       row.blood_group,
          tshirt_size:       row.tshirt_size,
          emergency_contact: row.emergency_contact,
          preferred_zone:    row.preferred_zone,
          avatar_url:        row.avatar_url,
          referral_code:     row.referral_code,
          is_approved:       row.is_approved,
          is_online:         row.is_online,
          is_registered:     row.is_registered,
          status:            row.status,
          is_pilot_this_week: row.is_pilot_this_week,
        },
        stats: {
          total_earnings:          parseFloat(row.total_earnings || 0),
          total_orders_completed:  parseInt(row.total_orders_completed || 0, 10),
          weekly_orders_completed: parseInt(row.weekly_orders_completed || 0, 10),
          weekly_earnings:         parseFloat(row.weekly_earnings || 0),
          weekly_login_minutes:    parseInt(row.weekly_login_minutes || 0, 10),
          weekly_completion_score: parseFloat(row.weekly_completion_score || 0),
          rating:                  parseFloat(row.rating || 5.0),
        },
        vehicle: row.vehicle_type ? {
          vehicle_type:        row.vehicle_type,
          model_id:            row.model_id,
          model_name:          row.model_name,
          weight_capacity:     row.weight_capacity,
          dimensions:          row.dimensions,
          body_type:           row.body_type,
          registration_number: row.registration_number,
          is_verified:         row.vehicle_verified,
        } : null,
        bank: row.account_holder_name ? {
          account_holder_name: row.account_holder_name,
          account_number:      row.account_number,
          ifsc_code:           row.ifsc_code,
          bank_branch:         row.bank_branch,
          upi_id:              row.upi_id,
          is_verified:         row.bank_verified,
        } : null,
        documents: {
          aadhar_front_url:              row.aadhar_url ? row.aadhar_url.split(',')[0] : null,
          aadhar_back_url:               row.aadhar_url && row.aadhar_url.includes(',') ? row.aadhar_url.split(',')[1] : null,
          aadhar_status:                 row.verification_status,
          pan_front_url:                 row.pan_url ? row.pan_url.split(',')[0] : null,
          pan_back_url:                  row.pan_url && row.pan_url.includes(',') ? row.pan_url.split(',')[1] : null,
          pan_status:                    row.verification_status,
          license_front_url:             row.license_url ? row.license_url.split(',')[0] : null,
          license_back_url:              row.license_url && row.license_url.includes(',') ? row.license_url.split(',')[1] : null,
          license_status:                row.verification_status,
          rc_front_url:                  row.rc_url ? row.rc_url.split(',')[0] : null,
          rc_back_url:                   row.rc_url && row.rc_url.includes(',') ? row.rc_url.split(',')[1] : null,
          rc_status:                     row.verification_status,
          verification_status:           row.verification_status,
          verification_rejection_reason: null,
          kyc_complete:                  row.verification_status === 'verified',
        },
        wallet: {
          balance:          parseFloat(row.balance || 0),
          outstanding_dues: parseFloat(row.outstanding_dues || 0),
          today_earnings:   parseFloat(row.wallet_today_earnings || 0),
        },
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to fetch profile' });
  }
}

// ──────────────────────────────────────────────────────────────
// PUT /api/driver/profile
// ──────────────────────────────────────────────────────────────
async function updateProfile(request, reply) {
  const driverId = request.driver.id;
  const { fullName, dob, bloodGroup, tshirtSize, preferredZone, emergencyContact } = request.body;

  const updates = {};
  if (fullName)         updates.full_name         = fullName;
  if (dob)              updates.dob               = dob;
  if (bloodGroup)       updates.blood_group       = bloodGroup;
  if (tshirtSize)       updates.tshirt_size       = tshirtSize;
  if (preferredZone)    updates.preferred_zone    = preferredZone;
  if (emergencyContact) updates.emergency_contact = emergencyContact;

  if (Object.keys(updates).length === 0) {
    return reply.code(400).send({ success: false, message: 'No fields to update' });
  }

  try {
    const result = await db.update('driver_profiles', updates, { id: driverId });
    if (!result.length) {
      return reply.code(500).send({ success: false, message: 'Failed to update profile' });
    }
    return reply.send({ success: true, data: result[0] });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to update profile' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/driver/register
// ──────────────────────────────────────────────────────────────
async function completeRegistration(request, reply) {
  const driverId = request.driver.id;
  const {
    fullName, dob, emergencyContact, bloodGroup, tshirtSize, preferredZone,
    vehicleType, specificModelId, vehicleModelName, vehicleWeight,
    vehicleDimensions, bodyType, vehicleNumber,
    accountHolder, bankAccount, ifscCode, bankBranch, referralCode,
  } = request.body;

  const missingFields = [];
  if (!fullName)        missingFields.push('fullName');
  if (!vehicleType)     missingFields.push('vehicleType');
  if (!vehicleNumber)   missingFields.push('vehicleNumber');
  if (!bankAccount)     missingFields.push('bankAccount');
  if (!ifscCode)        missingFields.push('ifscCode');
  if (!accountHolder)   missingFields.push('accountHolder');

  if (missingFields.length > 0) {
    return reply.code(400).send({
      success: false,
      message: `Required fields missing: ${missingFields.join(', ')}`,
      missingFields,
    });
  }

  try {
    let finalDob = dob || null;
    if (finalDob && (finalDob.includes('----') || finalDob.includes('--') || finalDob === '')) {
      finalDob = null;
    }

    // 1. Update driver profile
    await db.update(
      'driver_profiles',
      {
        full_name:         fullName,
        dob:               finalDob,
        emergency_contact: emergencyContact || null,
        blood_group:       bloodGroup || null,
        tshirt_size:       tshirtSize || null,
        preferred_zone:    preferredZone || null,
        is_registered:     true,
      },
      { id: driverId }
    );

    // 2. Upsert vehicle
    const vehicleData = {
      driver_id:           driverId,
      vehicle_type:        vehicleType,
      model_id:            specificModelId   || null,
      model_name:          vehicleModelName  || null,
      weight_capacity:     vehicleWeight ? parseFloat(vehicleWeight) || null : null,
      dimensions:          vehicleDimensions || null,
      body_type:           bodyType          || null,
      registration_number: vehicleNumber.toUpperCase(),
      is_active:           true,
    };

    const existingVehicle = await db.selectOne('driver_vehicles', { driver_id: driverId });
    if (existingVehicle) {
      await db.update('driver_vehicles', vehicleData, { driver_id: driverId });
    } else {
      await db.insert('driver_vehicles', vehicleData);
    }

    // 3. Upsert bank
    const bankData = {
      driver_id:           driverId,
      account_holder_name: accountHolder,
      account_number:      bankAccount,
      ifsc_code:           ifscCode.toUpperCase(),
      is_verified:         false,
    };

    const existingBank = await db.selectOne('driver_bank_accounts', { driver_id: driverId });
    if (existingBank) {
      await db.update('driver_bank_accounts', bankData, { driver_id: driverId });
    } else {
      await db.insert('driver_bank_accounts', bankData);
    }

    // 4. Handle referral
    if (referralCode) {
      const referrer = await db.selectOne('driver_profiles', { referral_code: referralCode.toUpperCase() });
      if (referrer && referrer.id !== driverId) {
        const existing = await db.selectOne('driver_referrals', {
          referrer_id: referrer.id,
          referred_id: driverId,
        });
        if (!existing) {
          await db.insert('driver_referrals', {
            referrer_id: referrer.id,
            referred_id: driverId,
            bonus_paid:  false,
          }).catch(() => {}); // non-fatal
        }
      }
    }

    // 5. Sync name+avatar into driver_stats for leaderboard
    await db.update(
      'driver_stats',
      { driver_name: fullName },
      { driver_id: driverId }
    ).catch(() => {});

    const updatedDriver = await db.selectOne('driver_profiles', { id: driverId });

    return reply.send({
      success: true,
      message: 'Registration completed successfully',
      driver:  updatedDriver,
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Registration failed. Please try again.' });
  }
}

// ──────────────────────────────────────────────────────────────
// PUT /api/driver/online-status
// ──────────────────────────────────────────────────────────────
async function updateOnlineStatus(request, reply) {
  const driverId = request.driver.id;
  const { isOnline } = request.body;

  try {
    await db.update(
      'driver_profiles',
      {
        is_online: isOnline,
        status:    isOnline ? 'online' : 'offline',
      },
      { id: driverId }
    );

    return reply.send({
      success:  true,
      isOnline,
      message:  isOnline ? 'You are now online' : 'You are now offline',
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to update online status' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/driver/gps
// ──────────────────────────────────────────────────────────────
async function updateGpsLocation(request, reply) {
  const driverId = request.driver.id;
  const { tripId, latitude, longitude, accuracy, speed, heading } = request.body;

  try {
    await db.insert('driver_gps_locations', {
      driver_id:   driverId,
      trip_id:     tripId || null,
      latitude,
      longitude,
      accuracy:    accuracy || null,
      speed:       speed    || null,
      heading:     heading  || null,
      recorded_at: new Date().toISOString(),
    });

    return reply.send({ success: true });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to record GPS' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/driver/upload-avatar
// ──────────────────────────────────────────────────────────────
async function uploadAvatar(request, reply) {
  const driverId = request.driver.id;

  try {
    const data   = await request.file();
    const buffer = await data.toBuffer();

    const result = await uploadFile({
      bucket:   process.env.STORAGE_BUCKET_AVATARS || 'driver-avatars',
      folder:   driverId,
      filename: data.filename,
      buffer,
      mimetype: data.mimetype,
    });

    await db.update('driver_profiles', { avatar_url: result.publicUrl }, { id: driverId });
    // Keep leaderboard denormalized copy in sync
    await db.update('driver_stats', { avatar_url: result.publicUrl }, { driver_id: driverId }).catch(() => {});

    return reply.send({ success: true, avatarUrl: result.publicUrl });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: 'Failed to upload avatar' });
  }
}

// ──────────────────────────────────────────────────────────────
// POST /api/driver/upload-document
// ──────────────────────────────────────────────────────────────
async function uploadDocument(request, reply) {
  const driverId = request.driver.id;

  try {
    const parts = request.parts();
    const uploadedPaths = [];
    const uploadedUrls  = [];
    let docType = null;

    for await (const part of parts) {
      if (part.type === 'file') {
        const buffer = await part.toBuffer();
        const result = await uploadFile({
          bucket:   process.env.STORAGE_BUCKET_DOCUMENTS || 'driver-documents',
          folder:   `${driverId}/${part.fieldname}`,
          filename: part.filename,
          buffer,
          mimetype: part.mimetype,
        });
        uploadedPaths.push(result.path);
        uploadedUrls.push(result.publicUrl);
      } else if (part.fieldname === 'docType') {
        docType = part.value;
      }
    }

    const fieldMap = { aadhar: 'aadhar_url', pan: 'pan_url', license: 'license_url', rc: 'rc_url' };
    if (!fieldMap[docType]) {
      return reply.code(400).send({ success: false, message: `Invalid docType: ${docType}` });
    }

    const finalPath = uploadedPaths.join(',');

    const existingDoc = await db.selectOne('driver_documentss', { driver_id: driverId });
    if (existingDoc) {
      await db.update('driver_documentss', { [fieldMap[docType]]: finalPath, verification_status: 'pending' }, { driver_id: driverId });
    } else {
      await db.insert('driver_documentss', { driver_id: driverId, [fieldMap[docType]]: finalPath });
    }

    return reply.send({ success: true, path: finalPath, urls: uploadedUrls });
  } catch (err) {
    request.log.error(err);
    return reply.code(500).send({ success: false, message: 'Failed to upload document' });
  }
}

// ──────────────────────────────────────────────────────────────
// PUT /api/driver/update-document/:docType
// ──────────────────────────────────────────────────────────────
async function updateDocument(request, reply) {
  const driverId = request.driver.id;
  const { docType } = request.params;

  const validDocTypes = ['aadhar', 'pan', 'license', 'rc'];
  if (!validDocTypes.includes(docType)) {
    return reply.code(400).send({ success: false, message: `docType must be one of: ${validDocTypes.join(', ')}` });
  }

  try {
    const parts = request.parts();
    let frontImageBuffer = null, backImageBuffer = null;
    let frontFilename    = null, backFilename    = null;
    let frontMimetype    = null, backMimetype    = null;

    for await (const part of parts) {
      if (part.type === 'file') {
        const buffer = await part.toBuffer();
        if (part.fieldname === 'frontImage') {
          frontImageBuffer = buffer;
          frontFilename    = part.filename;
          frontMimetype    = part.mimetype;
        } else if (part.fieldname === 'backImage') {
          backImageBuffer = buffer;
          backFilename    = part.filename;
          backMimetype    = part.mimetype;
        }
      }
    }

    if (!frontImageBuffer && !backImageBuffer) {
      return reply.code(400).send({ success: false, message: 'At least one image (frontImage or backImage) is required' });
    }

    const existingDoc = await db.selectOne('driver_documentss', { driver_id: driverId });
    if (!existingDoc) {
      return reply.code(404).send({ success: false, message: 'Document record not found. Please complete registration first.' });
    }

    const fieldMapUrl    = { aadhar: 'aadhar_url',     pan: 'pan_url',     license: 'license_url',    rc: 'rc_url'    };

    const updateData   = {};
    const uploadedUrls = {};

    let currentUrls = existingDoc[fieldMapUrl[docType]] || '';
    let urlParts = currentUrls.includes(',') ? currentUrls.split(',') : [currentUrls, ''];

    if (frontImageBuffer) {
      const result = await uploadFile({ bucket: process.env.STORAGE_BUCKET_DOCUMENTS || 'driver-documents', folder: `${driverId}/${docType}`, filename: `front_${frontFilename}`, buffer: frontImageBuffer, mimetype: frontMimetype });
      urlParts[0] = result.path;
      uploadedUrls.frontUrl = result.publicUrl;
    }

    if (backImageBuffer) {
      const result = await uploadFile({ bucket: process.env.STORAGE_BUCKET_DOCUMENTS || 'driver-documents', folder: `${driverId}/${docType}`, filename: `back_${backFilename}`,  buffer: backImageBuffer,  mimetype: backMimetype  });
      urlParts[1] = result.path;
      uploadedUrls.backUrl = result.publicUrl;
    }

    updateData[fieldMapUrl[docType]] = urlParts.join(',');
    
    // Only set pending if both are populated
    const hasFront = !!urlParts[0];
    const hasBack  = !!urlParts[1];
    if (hasFront && hasBack) {
      updateData.verification_status = 'pending';
    }

    await db.update('driver_documentss', updateData, { driver_id: driverId });

    return reply.send({
      success: true,
      message: 'Document updated successfully',
      data: {
        docType,
        status:   updateData.verification_status || existingDoc.verification_status,
        frontUrl: uploadedUrls.frontUrl || urlParts[0],
        backUrl:  uploadedUrls.backUrl  || urlParts[1],
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to update document' });
  }
}

// ──────────────────────────────────────────────────────────────
// PUT /api/driver/bank
// ──────────────────────────────────────────────────────────────
async function updateBankAccount(request, reply) {
  const driverId = request.driver.id;
  const { accountHolder, accountNumber, ifscCode, bankBranch, upiId } = request.body;

  const updates = {};
  if (accountHolder)       updates.account_holder_name = accountHolder;
  if (accountNumber)       updates.account_number      = accountNumber;
  if (ifscCode)            updates.ifsc_code           = ifscCode.toUpperCase();
  // if (bankBranch)          updates.bank_branch         = bankBranch; // Column missing in DB
  // if (upiId !== undefined) updates.upi_id              = upiId; // Column missing in DB

  if (Object.keys(updates).length === 0) {
    return reply.code(400).send({ success: false, message: 'No fields to update' });
  }

  try {
    const existing = await db.selectOne('driver_bank_accounts', { driver_id: driverId });
    if (existing) {
      await db.update('driver_bank_accounts', updates, { driver_id: driverId });
    } else {
      await db.insert('driver_bank_accounts', { driver_id: driverId, ...updates });
    }
    return reply.send({ success: true, message: 'Bank details updated' });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to update bank details' });
  }
}

// ──────────────────────────────────────────────────────────────
// PUT /api/driver/vehicle
// ──────────────────────────────────────────────────────────────
async function updateVehicle(request, reply) {
  const driverId = request.driver.id;
  const { vehicleNumber } = request.body;

  if (!vehicleNumber) {
    return reply.code(400).send({ success: false, message: 'vehicleNumber is required' });
  }

  try {
    await db.update('driver_vehicles', { registration_number: vehicleNumber.toUpperCase() }, { driver_id: driverId });
    return reply.send({ success: true, message: 'Vehicle updated' });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to update vehicle' });
  }
}

// ──────────────────────────────────────────────────────────────
// GET /api/driver/notifications
// ──────────────────────────────────────────────────────────────
async function getNotifications(request, reply) {
  const driverId = request.driver.id;

  try {
    const data = await db.selectMany(
      'driver_notifications',
      { driver_id: driverId },
      { orderBy: 'created_at DESC', limit: 50 }
    );

    const unreadCount = (data || []).filter((n) => !n.is_read).length;
    return reply.send({ success: true, data: data || [], unreadCount });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to fetch notifications' });
  }
}

// ──────────────────────────────────────────────────────────────
// PUT /api/driver/notifications/mark-read
// ──────────────────────────────────────────────────────────────
async function markNotificationsRead(request, reply) {
  const driverId = request.driver.id;

  try {
    await db.query(
      'UPDATE driver_notifications SET is_read = true WHERE driver_id = $1 AND is_read = false',
      [driverId]
    );
    return reply.send({ success: true });
  } catch (error) {
    request.log.error(error);
    return reply.code(500).send({ success: false, message: 'Failed to mark notifications as read' });
  }
}

module.exports = {
  getProfile,
  updateProfile,
  completeRegistration,
  updateBankAccount,
  updateVehicle,
  updateOnlineStatus,
  updateGpsLocation,
  uploadAvatar,
  uploadDocument,
  updateDocument,
  getNotifications,
  markNotificationsRead,
};
