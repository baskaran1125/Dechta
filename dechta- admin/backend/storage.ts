import { db } from "./db";
import {
  users, products, orders, catalogItems, drivers, driverDocuments, workerSkills, workerDetails, walletTable, clients, jobs, supportTickets,
  vendorDocuments, workerDocuments, banners, appSettings, locationUpdates, vehiclePricing, manpowerPricing, notifications, notificationReads,
  conversations, messages, typingIndicators,
  type User, type InsertUser,
  type Product, type InsertProduct,
  type Order, type InsertOrder,
  type CatalogItem, type InsertCatalogItem,
  type Driver, type InsertDriver, type DriverDocument,
  type Manpower, type InsertManpower,
  type Client, type InsertClient,
  type Job, type InsertJob,
  type SupportTicket, type InsertSupportTicket,
  type VendorDocument, type ManpowerDocument,
  type Banner, type InsertBanner,
  type LocationUpdate, type InsertLocationUpdate,
  type AppSetting,
  type VehiclePricing, type InsertVehiclePricing,
  type ManpowerPricing, type InsertManpowerPricing,
  type Notification, type InsertNotification,
  type NotificationRead, type InsertNotificationRead,
  type Conversation, type InsertConversation,
  type Message, type InsertMessage
} from "./shared/schema";
import { eq, sql, and, or, asc, desc } from "drizzle-orm";

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;

  getProducts(): Promise<any[]>;
  getProductsByVendor(vendorId: number): Promise<any[]>;
  getApprovedProducts(): Promise<any[]>;
  getPendingProducts(): Promise<any[]>;
  approveProduct(id: number): Promise<Product>;
  rejectProduct(id: number, reason: string): Promise<Product>;
  createProduct(product: InsertProduct & { vendorId: number }): Promise<Product>;

  getCatalogItems(): Promise<CatalogItem[]>;
  createCatalogItem(item: InsertCatalogItem & { vendorId?: number }): Promise<CatalogItem>;
  getStats(dateFilter?: { startDate?: Date; endDate?: Date }): Promise<{ totalUsers: number, totalOrders: number, recentUsers: any[], recentOrders: any[], previousPeriodUsers?: number, previousPeriodOrders?: number }>;

  getOrdersForBuyer(buyerId: number): Promise<any[]>;
  getOrdersForVendor(vendorId: number): Promise<any[]>;
  createOrder(order: InsertOrder & { buyerId: number }): Promise<Order>;

  // Drivers
  getDrivers(): Promise<Driver[]>;
  getDriver(id: number): Promise<Driver | undefined>;
  createDriver(driver: InsertDriver): Promise<Driver>;
  updateDriverStatus(id: number, status: string): Promise<Driver>;
  getDriverDocuments(driverId: number): Promise<DriverDocument | undefined>;
  upsertDriverDocuments(driverId: number, docs: Partial<DriverDocument>): Promise<DriverDocument>;

  // Manpower
  getManpower(dateFilter?: { startDate?: Date; endDate?: Date }): Promise<any[]>;
  getManpowerById(id: string): Promise<any | undefined>;
  createManpower(worker: InsertManpower, skillData?: { skillName?: string; experience?: string; category?: string }): Promise<any>;
  updateManpowerStatus(id: string, status: string): Promise<any>;

  // Clients
  getClients(dateFilter?: { startDate?: Date; endDate?: Date }): Promise<Client[]>;
  getClient(id: number): Promise<Client | undefined>;
  createClient(client: InsertClient): Promise<Client>;

  // Jobs
  getJobs(dateFilter?: { startDate?: Date; endDate?: Date }): Promise<any[]>;
  createJob(job: InsertJob): Promise<Job>;
  updateJobStatus(id: number, status: string): Promise<Job>;
  assignJobDriver(jobId: number, driverId: number): Promise<Job>;
  assignJobWorker(jobId: number, workerId: string): Promise<Job>;

  // Support
  getSupportTickets(): Promise<any[]>;
  createSupportTicket(ticket: InsertSupportTicket): Promise<SupportTicket>;
  updateTicketStatus(id: number, status: string): Promise<SupportTicket>;

  // Conversations
  getConversation(id: number): Promise<any>;
  getConversations(entityType: string, entityId: string): Promise<any[]>;
  getSupportConversations(): Promise<any[]>;
  findOrCreateConversation(p1Type: string, p1Id: string, p2Type: string, p2Id: string, metadata?: any): Promise<Conversation>;
  updateConversationLastMessage(conversationId: number): Promise<void>;
  archiveConversation(id: number): Promise<Conversation>;

  // Messages
  getMessages(conversationId: number, limit?: number, before?: number): Promise<any[]>;
  createMessage(message: InsertMessage): Promise<Message>;
  markMessageAsRead(messageId: number): Promise<Message>;
  markConversationAsRead(conversationId: number, readerType: string, readerId: string): Promise<void>;

  // Onboarding
  getPendingVendors(): Promise<User[]>;
  getAllVendorsWithStatus(): Promise<any[]>;
  getVendorDocuments(vendorId: number): Promise<VendorDocument | undefined>;
  upsertVendorDocuments(vendorId: number, docs: Partial<VendorDocument>): Promise<VendorDocument>;
  verifyVendor(id: number): Promise<User>;
  rejectVendor(id: number, reason: string): Promise<User>;
  getPendingManpower(): Promise<any[]>;
  getAllManpowerWithStatus(): Promise<any[]>;
  getManpowerDocuments(workerId: string): Promise<ManpowerDocument | undefined>;
  upsertManpowerDocuments(workerId: string, docs: Partial<ManpowerDocument>): Promise<ManpowerDocument>;
  verifyManpowerWorker(id: string): Promise<any>;
  rejectManpowerWorker(id: string, reason: string): Promise<any>;

  // Settings
  getSetting(key: string): Promise<string | null>;
  upsertSetting(key: string, value: string): Promise<AppSetting>;

  // Banners
  getBanners(): Promise<Banner[]>;
  getActiveBanners(page?: string): Promise<Banner[]>;
  getBanner(id: number): Promise<Banner | undefined>;
  createBanner(banner: InsertBanner): Promise<Banner>;
  updateBanner(id: number, data: Partial<InsertBanner>): Promise<Banner>;
  deleteBanner(id: number): Promise<void>;

  // Location tracking
  upsertLocation(data: InsertLocationUpdate): Promise<LocationUpdate>;
  getLatestLocations(): Promise<LocationUpdate[]>;

  // Analytics
  getAnalytics(): Promise<any>;

  // Vehicle Pricing
  getVehiclePricing(): Promise<VehiclePricing[]>;
  getVehiclePricingByType(vehicleType: string): Promise<VehiclePricing | undefined>;
  createVehiclePricing(pricing: InsertVehiclePricing): Promise<VehiclePricing>;
  updateVehiclePricing(id: number, data: Partial<InsertVehiclePricing>): Promise<VehiclePricing>;
  deleteVehiclePricing(id: number): Promise<void>;

  // Manpower Pricing
  getManpowerPricing(): Promise<ManpowerPricing[]>;
  getManpowerPricingByCode(code: string): Promise<ManpowerPricing | undefined>;
  getManpowerPricingByCategory(category: string): Promise<ManpowerPricing[]>;
  createManpowerPricing(pricing: InsertManpowerPricing): Promise<ManpowerPricing>;
  updateManpowerPricing(id: number, data: Partial<InsertManpowerPricing>): Promise<ManpowerPricing>;
  deleteManpowerPricing(id: number): Promise<void>;

  // Notifications
  getNotifications(): Promise<Notification[]>;
  getNotificationById(id: number): Promise<Notification | undefined>;
  getNotificationsForApp(app: string): Promise<Notification[]>;
  createNotification(notification: InsertNotification): Promise<Notification>;
  updateNotification(id: number, data: Partial<InsertNotification>): Promise<Notification>;
  deleteNotification(id: number): Promise<void>;
  markNotificationSent(id: number): Promise<Notification>;
  markNotificationRead(notificationId: number, userId: number): Promise<NotificationRead>;
  getUserNotifications(userId: number, app: string): Promise<Notification[]>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(insertUser).returning();
    return user;
  }

  async getProducts(): Promise<any[]> {
    return await db.select({
      id: products.id,
      vendorId: products.vendorId,
      price: products.price,
      catalogItemId: products.catalogItemId,
      name: catalogItems.name,
      category: catalogItems.category,
      description: catalogItems.description,
      imageUrl: catalogItems.imageUrl,
      approvalStatus: products.approvalStatus,
      rejectionReason: products.rejectionReason,
    })
      .from(products)
      .innerJoin(catalogItems, eq(products.catalogItemId, catalogItems.id));
  }

  async getApprovedProducts(): Promise<any[]> {
    return await db.select({
      id: products.id,
      vendorId: products.vendorId,
      price: products.price,
      catalogItemId: products.catalogItemId,
      name: catalogItems.name,
      category: catalogItems.category,
      description: catalogItems.description,
      imageUrl: catalogItems.imageUrl,
    })
      .from(products)
      .innerJoin(catalogItems, eq(products.catalogItemId, catalogItems.id))
      .where(eq(products.approvalStatus, "approved"));
  }

  async getPendingProducts(): Promise<any[]> {
    return await db.select({
      id: products.id,
      vendorId: products.vendorId,
      price: products.price,
      catalogItemId: products.catalogItemId,
      name: catalogItems.name,
      category: catalogItems.category,
      description: catalogItems.description,
      imageUrl: catalogItems.imageUrl,
      approvalStatus: products.approvalStatus,
      rejectionReason: products.rejectionReason,
    })
      .from(products)
      .innerJoin(catalogItems, eq(products.catalogItemId, catalogItems.id))
      .where(eq(products.approvalStatus, "pending"));
  }

  async approveProduct(id: number): Promise<Product> {
    const [updated] = await db.update(products)
      .set({ approvalStatus: "approved", rejectionReason: null })
      .where(eq(products.id, id))
      .returning();
    return updated;
  }

  async rejectProduct(id: number, reason: string): Promise<Product> {
    const [updated] = await db.update(products)
      .set({ approvalStatus: "rejected", rejectionReason: reason })
      .where(eq(products.id, id))
      .returning();
    return updated;
  }

  async getProductsByVendor(vendorId: number): Promise<any[]> {
    return await db.select({
      id: products.id,
      vendorId: products.vendorId,
      price: products.price,
      sellingPrice: products.sellingPrice,
      hsnCode: products.hsnCode,
      gst: products.gst,
      stock: products.stock,
      catalogItemId: products.catalogItemId,
      name: catalogItems.name,
      category: catalogItems.category,
      description: catalogItems.description,
      imageUrl: catalogItems.imageUrl,
      approvalStatus: products.approvalStatus,
      rejectionReason: products.rejectionReason,
    })
      .from(products)
      .innerJoin(catalogItems, eq(products.catalogItemId, catalogItems.id))
      .where(eq(products.vendorId, vendorId));
  }

  async createProduct(product: InsertProduct & { vendorId: number }): Promise<Product> {
    const [newProduct] = await db.insert(products).values(product).returning();
    return newProduct;
  }

  async getCatalogItems(): Promise<CatalogItem[]> {
    return await db.select().from(catalogItems);
  }

  async createCatalogItem(item: InsertCatalogItem & { vendorId?: number }): Promise<CatalogItem> {
    const { vendorId, ...catalogData } = item;
    const [newItem] = await db.insert(catalogItems).values(catalogData).returning();
    
    if (vendorId) {
      await db.insert(products).values({
        vendorId,
        catalogItemId: newItem.id,
        price: catalogData.sellingPrice || "0",
        sellingPrice: catalogData.sellingPrice || "0",
        hsnCode: catalogData.hsnCode || null,
        gst: catalogData.gstPercent || "18",
        stock: catalogData.stock || 0,
        approvalStatus: "approved"
      });
    }

    return newItem;
  }

  async getStats(dateFilter?: { startDate?: Date; endDate?: Date }): Promise<{ totalUsers: number, totalOrders: number, recentUsers: any[], recentOrders: any[], previousPeriodUsers?: number, previousPeriodOrders?: number }> {
    const { startDate, endDate } = dateFilter || {};

    // Build date condition for users
    let userCount: number;
    if (startDate && endDate) {
      const [{ count }] = await db.select({ count: sql`count(*)`.mapWith(Number) })
        .from(users)
        .where(and(sql`${users.createdAt} >= ${startDate}`, sql`${users.createdAt} <= ${endDate}`));
      userCount = count;
    } else if (startDate) {
      const [{ count }] = await db.select({ count: sql`count(*)`.mapWith(Number) })
        .from(users)
        .where(sql`${users.createdAt} >= ${startDate}`);
      userCount = count;
    } else {
      const [{ count }] = await db.select({ count: sql`count(*)`.mapWith(Number) }).from(users);
      userCount = count;
    }

    const [{ count: orderCount }] = await db.select({ count: sql`count(*)`.mapWith(Number) }).from(orders);

    const recentUsers = await db.select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role
    }).from(users).orderBy(sql`${users.id} DESC`).limit(5);

    const recentOrders = await db.select({
      id: orders.id,
      quantity: orders.quantity,
      status: orders.status,
      product: {
        name: catalogItems.name,
        price: products.price
      },
      buyer: {
        name: users.name,
        email: users.email
      }
    })
      .from(orders)
      .innerJoin(products, eq(orders.productId, products.id))
      .innerJoin(catalogItems, eq(products.catalogItemId, catalogItems.id))
      .innerJoin(users, eq(orders.buyerId, users.id))
      .orderBy(sql`${orders.id} DESC`)
      .limit(5);

    // Calculate previous period for trend comparison
    let previousPeriodUsers: number | undefined;
    if (startDate && endDate) {
      const periodMs = endDate.getTime() - startDate.getTime();
      const prevStart = new Date(startDate.getTime() - periodMs);
      const prevEnd = new Date(startDate.getTime() - 1);

      const [{ count: prevUserCount }] = await db.select({ count: sql`count(*)`.mapWith(Number) })
        .from(users)
        .where(and(sql`${users.createdAt} >= ${prevStart}`, sql`${users.createdAt} <= ${prevEnd}`));
      previousPeriodUsers = prevUserCount;
    }

    return { totalUsers: userCount, totalOrders: orderCount, recentUsers, recentOrders, previousPeriodUsers };
  }

  async getOrdersForBuyer(buyerId: number): Promise<any[]> {
    const results = await db.select({
      id: orders.id,
      quantity: orders.quantity,
      status: orders.status,
      product: {
        id: products.id,
        price: products.price,
        name: catalogItems.name,
        category: catalogItems.category,
        imageUrl: catalogItems.imageUrl
      },
      buyer: { id: users.id, name: users.name, email: users.email }
    })
      .from(orders)
      .innerJoin(products, eq(orders.productId, products.id))
      .innerJoin(catalogItems, eq(products.catalogItemId, catalogItems.id))
      .innerJoin(users, eq(orders.buyerId, users.id))
      .where(eq(orders.buyerId, buyerId));

    return results;
  }

  async getOrdersForVendor(vendorId: number): Promise<any[]> {
    const results = await db.select({
      id: orders.id,
      quantity: orders.quantity,
      status: orders.status,
      product: {
        id: products.id,
        price: products.price,
        name: catalogItems.name,
        category: catalogItems.category,
        imageUrl: catalogItems.imageUrl
      },
      buyer: { id: users.id, name: users.name, email: users.email }
    })
      .from(orders)
      .innerJoin(products, eq(orders.productId, products.id))
      .innerJoin(catalogItems, eq(products.catalogItemId, catalogItems.id))
      .innerJoin(users, eq(orders.buyerId, users.id))
      .where(eq(products.vendorId, vendorId));

    return results;
  }

  async createOrder(order: InsertOrder & { buyerId: number }): Promise<Order> {
    const [newOrder] = await db.insert(orders).values(order).returning();
    return newOrder;
  }

  // Drivers
  async getDrivers(): Promise<Driver[]> {
    return await db.select().from(drivers).orderBy(sql`${drivers.id} DESC`);
  }

  async getDriver(id: number): Promise<Driver | undefined> {
    const [driver] = await db.select().from(drivers).where(eq(drivers.id, id));
    return driver;
  }

  async createDriver(driver: InsertDriver): Promise<Driver> {
    const [newDriver] = await db.insert(drivers).values(driver).returning();
    return newDriver;
  }

  async updateDriverStatus(id: number, status: string): Promise<Driver> {
    const [updated] = await db.update(drivers)
      .set({ status: status as any })
      .where(eq(drivers.id, id))
      .returning();
    return updated;
  }

  async getDriverDocuments(driverId: number): Promise<DriverDocument | undefined> {
    const [doc] = await db.select().from(driverDocuments).where(eq(driverDocuments.driverId, driverId));
    return doc;
  }

  async upsertDriverDocuments(driverId: number, docs: Partial<DriverDocument>): Promise<DriverDocument> {
    const existing = await this.getDriverDocuments(driverId);
    if (existing) {
      const [updated] = await db.update(driverDocuments)
        .set(docs)
        .where(eq(driverDocuments.driverId, driverId))
        .returning();
      return updated;
    }
    const [created] = await db.insert(driverDocuments).values({ driverId, ...docs } as any).returning();
    return created;
  }

  // Manpower (worker_skills + worker_details)
  async getManpower(dateFilter?: { startDate?: Date; endDate?: Date }): Promise<any[]> {
    const { startDate, endDate } = dateFilter || {};

    let query = db.select({
      id: workerSkills.id,
      fullName: workerSkills.fullName,
      phone: workerSkills.phone,
      state: workerSkills.state,
      city: workerSkills.city,
      area: workerSkills.area,
      qualification: workerSkills.qualification,
      aadharNumber: workerSkills.aadharNumber,
      panNumber: workerSkills.panNumber,
      serviceAddress: workerSkills.serviceAddress,
      bankAccountNumber: workerSkills.bankAccountNumber,
      bankIFSC: workerSkills.bankIFSC,
      bankName: workerSkills.bankName,
      bankBranch: workerSkills.bankBranch,
      rating: workerSkills.rating,
      reviewsCount: workerSkills.reviewsCount,
      isApproved: workerSkills.isApproved,
      isOnline: workerSkills.isOnline,
      isFrozen: workerSkills.isFrozen,
      createdAt: workerSkills.createdAt,
      skill: workerDetails.skillName,
      experience: workerDetails.experience,
      category: workerDetails.category,
    })
      .from(workerSkills)
      .leftJoin(workerDetails, eq(workerDetails.workerId, workerSkills.id));

    let rows;
    if (startDate && endDate) {
      rows = await query
        .where(and(sql`${workerSkills.createdAt} >= ${startDate}`, sql`${workerSkills.createdAt} <= ${endDate}`))
        .orderBy(sql`${workerSkills.createdAt} DESC`);
    } else if (startDate) {
      rows = await query
        .where(sql`${workerSkills.createdAt} >= ${startDate}`)
        .orderBy(sql`${workerSkills.createdAt} DESC`);
    } else {
      rows = await query.orderBy(sql`${workerSkills.createdAt} DESC`);
    }

    return rows.map(r => ({
      ...r,
      status: r.isFrozen ? 'inactive' : (r.isApproved && r.isOnline ? 'available' : 'busy'),
    }));
  }

  async createManpower(worker: InsertManpower, skillData?: { skillName?: string; experience?: string; category?: string }): Promise<any> {
    const [newWorker] = await db.insert(workerSkills).values(worker).returning();
    if (skillData && (skillData.skillName || skillData.experience || skillData.category)) {
      await db.insert(workerDetails).values({
        workerId: newWorker.id,
        skillName: skillData.skillName || null,
        experience: skillData.experience || null,
        category: skillData.category || null,
      });
    }
    // Create wallet entry
    await db.insert(walletTable).values({ workerId: newWorker.id }).onConflictDoNothing();
    return newWorker;
  }

  async updateManpowerStatus(id: string, status: string): Promise<any> {
    const updates: any = {};
    if (status === 'available') { updates.isOnline = true; updates.isFrozen = false; }
    else if (status === 'busy') { updates.isOnline = false; }
    else if (status === 'inactive') { updates.isFrozen = true; updates.isOnline = false; }
    const [updated] = await db.update(workerSkills)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(workerSkills.id, id))
      .returning();
    return updated;
  }

  async getManpowerById(id: string): Promise<any | undefined> {
    const [worker] = await db.select({
      id: workerSkills.id,
      fullName: workerSkills.fullName,
      phone: workerSkills.phone,
      state: workerSkills.state,
      city: workerSkills.city,
      area: workerSkills.area,
      qualification: workerSkills.qualification,
      isApproved: workerSkills.isApproved,
      isOnline: workerSkills.isOnline,
      isFrozen: workerSkills.isFrozen,
      rating: workerSkills.rating,
      reviewsCount: workerSkills.reviewsCount,
    }).from(workerSkills).where(eq(workerSkills.id, id));

    if (!worker) return undefined;

    return {
      ...worker,
      status: worker.isFrozen ? 'inactive' : (worker.isApproved && worker.isOnline ? 'available' : 'busy'),
    };
  }

  // Clients
  async getClients(dateFilter?: { startDate?: Date; endDate?: Date }): Promise<Client[]> {
    const { startDate, endDate } = dateFilter || {};

    if (startDate && endDate) {
      return await db.select().from(clients)
        .where(and(sql`${clients.createdAt} >= ${startDate}`, sql`${clients.createdAt} <= ${endDate}`))
        .orderBy(sql`${clients.id} DESC`);
    } else if (startDate) {
      return await db.select().from(clients)
        .where(sql`${clients.createdAt} >= ${startDate}`)
        .orderBy(sql`${clients.id} DESC`);
    }
    return await db.select().from(clients).orderBy(sql`${clients.id} DESC`);
  }

  async getClient(id: number): Promise<Client | undefined> {
    const [client] = await db.select().from(clients).where(eq(clients.id, id));
    return client;
  }

  async createClient(client: InsertClient): Promise<Client> {
    const [newClient] = await db.insert(clients).values(client).returning();
    return newClient;
  }

  // Jobs
  async getJobs(dateFilter?: { startDate?: Date; endDate?: Date }): Promise<any[]> {
    const { startDate, endDate } = dateFilter || {};

    const baseSelect = {
      id: jobs.id,
      title: jobs.title,
      description: jobs.description,
      jobType: jobs.jobType,
      status: jobs.status,
      deadline: jobs.deadline,
      createdAt: jobs.createdAt,
      client: {
        id: clients.id,
        name: clients.name,
        email: clients.email,
        phone: clients.phone,
        area: clients.area
      },
      assignedDriverId: jobs.assignedDriverId,
      assignedWorkerId: jobs.assignedWorkerId
    };

    if (startDate && endDate) {
      return await db.select(baseSelect)
        .from(jobs)
        .innerJoin(clients, eq(jobs.clientId, clients.id))
        .where(and(sql`${jobs.createdAt} >= ${startDate}`, sql`${jobs.createdAt} <= ${endDate}`))
        .orderBy(sql`${jobs.id} DESC`);
    } else if (startDate) {
      return await db.select(baseSelect)
        .from(jobs)
        .innerJoin(clients, eq(jobs.clientId, clients.id))
        .where(sql`${jobs.createdAt} >= ${startDate}`)
        .orderBy(sql`${jobs.id} DESC`);
    }

    return await db.select(baseSelect)
      .from(jobs)
      .innerJoin(clients, eq(jobs.clientId, clients.id))
      .orderBy(sql`${jobs.id} DESC`);
  }

  async createJob(job: InsertJob): Promise<Job> {
    const [newJob] = await db.insert(jobs).values(job).returning();
    return newJob;
  }

  async updateJobStatus(id: number, status: string): Promise<Job> {
    const [updated] = await db.update(jobs)
      .set({ status: status as any })
      .where(eq(jobs.id, id))
      .returning();
    return updated;
  }

  async assignJobDriver(jobId: number, driverId: number): Promise<Job> {
    const [updated] = await db.update(jobs)
      .set({ assignedDriverId: driverId })
      .where(eq(jobs.id, jobId))
      .returning();
    return updated;
  }

  async assignJobWorker(jobId: number, workerId: string): Promise<Job> {
    const [updated] = await db.update(jobs)
      .set({ assignedWorkerId: workerId })
      .where(eq(jobs.id, jobId))
      .returning();
    return updated;
  }

  // Support
  async getSupportTickets(): Promise<any[]> {
    return await db.select({
      id: supportTickets.id,
      subject: supportTickets.subject,
      description: supportTickets.description,
      status: supportTickets.status,
      priority: supportTickets.priority,
      createdAt: supportTickets.createdAt,
      updatedAt: supportTickets.updatedAt,
      user: {
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role
      }
    })
      .from(supportTickets)
      .innerJoin(users, eq(supportTickets.userId, users.id))
      .orderBy(sql`${supportTickets.id} DESC`);
  }

  async createSupportTicket(ticket: InsertSupportTicket): Promise<SupportTicket> {
    const [newTicket] = await db.insert(supportTickets).values(ticket).returning();
    return newTicket;
  }

  async updateTicketStatus(id: number, status: string): Promise<SupportTicket> {
    const [updated] = await db.update(supportTickets)
      .set({ status: status as any, updatedAt: sql`CURRENT_TIMESTAMP` })
      .where(eq(supportTickets.id, id))
      .returning();
    return updated;
  }

  // Conversations
  async getConversation(id: number) {
    const [conversation] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, id));

    if (!conversation) return null;

    // Get unread count
    const unreadCount = await db
      .select({ count: sql<number>`count(*)` })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, id),
          sql`${messages.readAt} IS NULL`
        )
      );

    return { ...conversation, unreadCount: unreadCount[0]?.count || 0 };
  }

  async getConversations(entityType: string, entityId: string) {
    const convos = await db
      .select()
      .from(conversations)
      .where(
        or(
          and(
            eq(conversations.participant1Type, entityType),
            eq(conversations.participant1Id, entityId)
          ),
          and(
            eq(conversations.participant2Type, entityType),
            eq(conversations.participant2Id, entityId)
          )
        )
      )
      .orderBy(desc(conversations.lastMessageAt));

    // Get last message and unread count for each
    return await Promise.all(
      convos.map(async (convo) => {
        const lastMsg = await db
          .select()
          .from(messages)
          .where(eq(messages.conversationId, convo.id))
          .orderBy(desc(messages.createdAt))
          .limit(1);

        const unreadCount = await db
          .select({ count: sql<number>`count(*)` })
          .from(messages)
          .where(
            and(
              eq(messages.conversationId, convo.id),
              sql`${messages.readAt} IS NULL`,
              // Not sent by current user
              sql`NOT (${messages.senderType} = ${entityType} AND ${messages.senderId} = ${entityId})`
            )
          );

        return {
          ...convo,
          lastMessage: lastMsg[0] || null,
          unreadCount: unreadCount[0]?.count || 0,
        };
      })
    );
  }

  async findOrCreateConversation(
    p1Type: string, p1Id: string,
    p2Type: string, p2Id: string,
    metadata?: any
  ) {
    // Try to find existing conversation (bidirectional)
    const existing = await db
      .select()
      .from(conversations)
      .where(
        or(
          and(
            eq(conversations.participant1Type, p1Type),
            eq(conversations.participant1Id, p1Id),
            eq(conversations.participant2Type, p2Type),
            eq(conversations.participant2Id, p2Id)
          ),
          and(
            eq(conversations.participant1Type, p2Type),
            eq(conversations.participant1Id, p2Id),
            eq(conversations.participant2Type, p1Type),
            eq(conversations.participant2Id, p1Id)
          )
        )
      )
      .limit(1);

    if (existing[0]) return existing[0];

    // Create new conversation
    const [newConvo] = await db
      .insert(conversations)
      .values({
        participant1Type: p1Type,
        participant1Id: p1Id,
        participant2Type: p2Type,
        participant2Id: p2Id,
        ...metadata,
      })
      .returning();

    return newConvo;
  }

  async updateConversationLastMessage(conversationId: number) {
    await db
      .update(conversations)
      .set({ lastMessageAt: sql`NOW()` })
      .where(eq(conversations.id, conversationId));
  }

  async archiveConversation(id: number) {
    const [archived] = await db
      .update(conversations)
      .set({ status: "archived" })
      .where(eq(conversations.id, id))
      .returning();
    return archived;
  }

  // Messages
  async getMessages(conversationId: number, limit = 50, before?: number) {
    let query = db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(desc(messages.createdAt))
      .limit(limit);

    if (before) {
      query = query.where(
        and(
          eq(messages.conversationId, conversationId),
          sql`${messages.id} < ${before}`
        )
      ) as any;
    }

    const msgs = await query;
    return msgs.reverse(); // Chronological order
  }

  async createMessage(message: InsertMessage) {
    const [newMsg] = await db
      .insert(messages)
      .values(message)
      .returning();

    // Update conversation's lastMessageAt
    await this.updateConversationLastMessage(message.conversationId);

    return newMsg;
  }

  async markMessageAsRead(messageId: number) {
    const [updated] = await db
      .update(messages)
      .set({ readAt: sql`NOW()` })
      .where(eq(messages.id, messageId))
      .returning();
    return updated;
  }

  async markConversationAsRead(
    conversationId: number,
    readerType: string,
    readerId: string
  ) {
    await db
      .update(messages)
      .set({ readAt: sql`NOW()` })
      .where(
        and(
          eq(messages.conversationId, conversationId),
          sql`${messages.readAt} IS NULL`,
          // Not sent by reader
          sql`NOT (${messages.senderType} = ${readerType} AND ${messages.senderId} = ${readerId})`
        )
      );
  }

  async getSupportConversations(): Promise<any[]> {
    const convos = await db
      .select()
      .from(conversations)
      .where(eq(conversations.conversationType, "support"))
      .orderBy(desc(conversations.lastMessageAt));

    return await Promise.all(
      convos.map(async (convo) => {
        const lastMsg = await db
          .select()
          .from(messages)
          .where(eq(messages.conversationId, convo.id))
          .orderBy(desc(messages.createdAt))
          .limit(1);

        const unreadCount = await db
          .select({ count: sql<number>`count(*)` })
          .from(messages)
          .where(
            and(
              eq(messages.conversationId, convo.id),
              sql`${messages.readAt} IS NULL`,
              sql`NOT (${messages.senderType} = 'user' AND ${messages.senderId} = '0')`
            )
          );

        let ticket = null;
        if (convo.supportTicketId) {
          const [t] = await db
            .select()
            .from(supportTickets)
            .where(eq(supportTickets.id, convo.supportTicketId))
            .limit(1);
          ticket = t || null;
        }

        // Identify the non-admin participant for name lookup
        const isAdminP1 = convo.participant1Type === 'user' && convo.participant1Id === '0';
        const otherType = isAdminP1 ? convo.participant2Type : convo.participant1Type;
        const otherId = isAdminP1 ? convo.participant2Id : convo.participant1Id;

        return {
          ...convo,
          lastMessage: lastMsg[0] || null,
          unreadCount: unreadCount[0]?.count || 0,
          supportTicket: ticket,
          _otherType: otherType,
          _otherId: otherId,
        };
      })
    );
  }

  // Onboarding - Vendors
  async getPendingVendors(): Promise<User[]> {
    return await db.select().from(users)
      .where(and(eq(users.role, "vendor"), eq(users.verificationStatus, "pending")))
      .orderBy(sql`${users.id} DESC`);
  }

  async getAllVendorsWithStatus(): Promise<any[]> {
    const rows = await db.select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      phone: users.phone,
      ownerName: users.ownerName,
      whatsappNumber: users.whatsappNumber,
      businessAddress: users.businessAddress,
      warehouseAddress: users.warehouseAddress,
      googleMapsLocation: users.googleMapsLocation,
      yearsOfBusinessExperience: users.yearsOfBusinessExperience,
      businessType: users.businessType,
      verificationStatus: users.verificationStatus,
      rejectionReason: users.rejectionReason,
      createdAt: users.createdAt,
      totalProducts: sql<number>`count(${products.id})`.mapWith(Number),
    })
      .from(users)
      .leftJoin(products, eq(products.vendorId, users.id))
      .where(eq(users.role, "vendor"))
      .groupBy(users.id)
      .orderBy(sql`${users.id} DESC`);
    return rows;
  }

  async getVendorDocuments(vendorId: number): Promise<VendorDocument | undefined> {
    const [doc] = await db.select().from(vendorDocuments).where(eq(vendorDocuments.vendorId, vendorId));
    return doc;
  }

  async upsertVendorDocuments(vendorId: number, docs: Partial<VendorDocument>): Promise<VendorDocument> {
    const existing = await this.getVendorDocuments(vendorId);
    if (existing) {
      const [updated] = await db.update(vendorDocuments)
        .set(docs)
        .where(eq(vendorDocuments.vendorId, vendorId))
        .returning();
      return updated;
    }
    const [created] = await db.insert(vendorDocuments).values({ vendorId, ...docs }).returning();
    return created;
  }

  async verifyVendor(id: number): Promise<User> {
    const [updated] = await db.update(users)
      .set({ verificationStatus: "verified", rejectionReason: null })
      .where(eq(users.id, id))
      .returning();
    return updated;
  }

  async rejectVendor(id: number, reason: string): Promise<User> {
    const [updated] = await db.update(users)
      .set({ verificationStatus: "rejected", rejectionReason: reason })
      .where(eq(users.id, id))
      .returning();
    return updated;
  }

  // Onboarding - Manpower
  async getPendingManpower(): Promise<any[]> {
    const rows = await db.select({
      id: workerSkills.id,
      fullName: workerSkills.fullName,
      phone: workerSkills.phone,
      state: workerSkills.state,
      city: workerSkills.city,
      area: workerSkills.area,
      qualification: workerSkills.qualification,
      aadharNumber: workerSkills.aadharNumber,
      panNumber: workerSkills.panNumber,
      serviceAddress: workerSkills.serviceAddress,
      isApproved: workerSkills.isApproved,
      isFrozen: workerSkills.isFrozen,
      createdAt: workerSkills.createdAt,
      skill: workerDetails.skillName,
      experience: workerDetails.experience,
    })
      .from(workerSkills)
      .leftJoin(workerDetails, eq(workerDetails.workerId, workerSkills.id))
      .where(and(eq(workerSkills.isApproved, false), eq(workerSkills.isFrozen, false)))
      .orderBy(sql`${workerSkills.createdAt} DESC`);
    return rows.map(r => ({
      ...r,
      verificationStatus: 'pending',
    }));
  }

  async getAllManpowerWithStatus(): Promise<any[]> {
    const rows = await db.select({
      id: workerSkills.id,
      fullName: workerSkills.fullName,
      phone: workerSkills.phone,
      state: workerSkills.state,
      city: workerSkills.city,
      area: workerSkills.area,
      qualification: workerSkills.qualification,
      aadharNumber: workerSkills.aadharNumber,
      panNumber: workerSkills.panNumber,
      serviceAddress: workerSkills.serviceAddress,
      isApproved: workerSkills.isApproved,
      isFrozen: workerSkills.isFrozen,
      createdAt: workerSkills.createdAt,
      skill: workerDetails.skillName,
      experience: workerDetails.experience,
    })
      .from(workerSkills)
      .leftJoin(workerDetails, eq(workerDetails.workerId, workerSkills.id))
      .orderBy(sql`${workerSkills.createdAt} DESC`);
    return rows.map(r => ({
      ...r,
      verificationStatus: r.isApproved ? 'verified' : (r.isFrozen ? 'rejected' : 'pending'),
    }));
  }

  async getManpowerDocuments(workerId: string): Promise<ManpowerDocument | undefined> {
    const [doc] = await db.select().from(workerDocuments).where(eq(workerDocuments.workerId, workerId));
    return doc;
  }

  async upsertManpowerDocuments(workerId: string, docs: Partial<ManpowerDocument>): Promise<ManpowerDocument> {
    const existing = await this.getManpowerDocuments(workerId);
    if (existing) {
      const [updated] = await db.update(workerDocuments)
        .set(docs)
        .where(eq(workerDocuments.workerId, workerId))
        .returning();
      return updated;
    }
    const [created] = await db.insert(workerDocuments).values({ workerId, ...docs }).returning();
    return created;
  }

  async verifyManpowerWorker(id: string): Promise<any> {
    const [updated] = await db.update(workerSkills)
      .set({ isApproved: true, isFrozen: false, updatedAt: new Date() })
      .where(eq(workerSkills.id, id))
      .returning();
    return updated;
  }

  async rejectManpowerWorker(id: string, reason: string): Promise<any> {
    const [updated] = await db.update(workerSkills)
      .set({ isFrozen: true, isApproved: false, updatedAt: new Date() })
      .where(eq(workerSkills.id, id))
      .returning();
    return updated;
  }
  // Settings
  async getSetting(key: string): Promise<string | null> {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key));
    return row?.value ?? null;
  }

  async upsertSetting(key: string, value: string): Promise<AppSetting> {
    const existing = await db.select().from(appSettings).where(eq(appSettings.key, key));
    if (existing.length > 0) {
      const [updated] = await db.update(appSettings).set({ value, updatedAt: new Date() }).where(eq(appSettings.key, key)).returning();
      return updated;
    }
    const [created] = await db.insert(appSettings).values({ key, value }).returning();
    return created;
  }

  // Banners
  async getBanners(): Promise<Banner[]> {
    return await db.select().from(banners).orderBy(asc(banners.displayOrder), desc(banners.id));
  }

  async getActiveBanners(page?: string): Promise<Banner[]> {
    const now = new Date();
    const active = await db.select().from(banners)
      .where(eq(banners.active, "true"))
      .orderBy(asc(banners.displayOrder), desc(banners.id));

    return active.filter((banner) => {
      const startOk = !banner.startDate || new Date(banner.startDate) <= now;
      const endOk = !banner.endDate || new Date(banner.endDate) >= now;
      const targets = (banner.targetPages || 'all')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const pageOk = !page || targets.includes('all') || targets.includes(page);
      return startOk && endOk && pageOk;
    });
  }

  async getBanner(id: number): Promise<Banner | undefined> {
    const [banner] = await db.select().from(banners).where(eq(banners.id, id));
    return banner;
  }

  async createBanner(banner: InsertBanner): Promise<Banner> {
    const [newBanner] = await db.insert(banners).values(banner).returning();
    return newBanner;
  }

  async updateBanner(id: number, data: Partial<InsertBanner>): Promise<Banner> {
    const [updated] = await db.update(banners).set(data).where(eq(banners.id, id)).returning();
    return updated;
  }

  async deleteBanner(id: number): Promise<void> {
    await db.delete(banners).where(eq(banners.id, id));
  }

  // ═══════════════════════════════════════════════
  // LOCATION TRACKING
  // ═══════════════════════════════════════════════

  async upsertLocation(data: InsertLocationUpdate): Promise<LocationUpdate> {
    // Delete old location for this entity, insert new one
    await db.delete(locationUpdates).where(
      and(
        eq(locationUpdates.entityType, data.entityType),
        eq(locationUpdates.entityId, data.entityId)
      )
    );
    const [loc] = await db.insert(locationUpdates).values(data).returning();
    return loc;
  }

  async getLatestLocations(): Promise<LocationUpdate[]> {
    return await db.select().from(locationUpdates).orderBy(desc(locationUpdates.updatedAt));
  }

  // ═══════════════════════════════════════════════
  // ANALYTICS
  // ═══════════════════════════════════════════════

  async getAnalytics(): Promise<any> {
    // Total counts
    const [userCount] = await db.select({ count: sql<number>`count(*)` }).from(users);
    const [orderCount] = await db.select({ count: sql<number>`count(*)` }).from(orders);
    const [driverCount] = await db.select({ count: sql<number>`count(*)` }).from(drivers);
    const [workerCount] = await db.select({ count: sql<number>`count(*)` }).from(workerSkills);
    const [clientCount] = await db.select({ count: sql<number>`count(*)` }).from(clients);
    const [jobCount] = await db.select({ count: sql<number>`count(*)` }).from(jobs);
    const [productCount] = await db.select({ count: sql<number>`count(*)` }).from(products);
    const [ticketCount] = await db.select({ count: sql<number>`count(*)` }).from(supportTickets);

    // Orders by status
    const ordersByStatus = await db.select({
      status: orders.status,
      count: sql<number>`count(*)`
    }).from(orders).groupBy(orders.status);

    // Jobs by status
    const jobsByStatus = await db.select({
      status: jobs.status,
      count: sql<number>`count(*)`
    }).from(jobs).groupBy(jobs.status);

    // Users by role
    const usersByRole = await db.select({
      role: users.role,
      count: sql<number>`count(*)`
    }).from(users).groupBy(users.role);

    // Tickets by status
    const ticketsByStatus = await db.select({
      status: supportTickets.status,
      count: sql<number>`count(*)`
    }).from(supportTickets).groupBy(supportTickets.status);

    // Tickets by priority
    const ticketsByPriority = await db.select({
      priority: supportTickets.priority,
      count: sql<number>`count(*)`
    }).from(supportTickets).groupBy(supportTickets.priority);

    // Recent registrations (daily for last 30 days)
    const userGrowth = await db.select({
      date: sql<string>`to_char(created_at, 'YYYY-MM-DD')`,
      count: sql<number>`count(*)`
    }).from(users)
      .where(sql`created_at >= NOW() - INTERVAL '30 days'`)
      .groupBy(sql`to_char(created_at, 'YYYY-MM-DD')`)
      .orderBy(sql`to_char(created_at, 'YYYY-MM-DD')`);

    // Jobs over time (daily for last 30 days)
    const jobsOverTime = await db.select({
      date: sql<string>`to_char(created_at, 'YYYY-MM-DD')`,
      count: sql<number>`count(*)`
    }).from(jobs)
      .where(sql`created_at >= NOW() - INTERVAL '30 days'`)
      .groupBy(sql`to_char(created_at, 'YYYY-MM-DD')`)
      .orderBy(sql`to_char(created_at, 'YYYY-MM-DD')`);

    // Drivers by status
    const driversByStatus = await db.select({
      status: drivers.status,
      count: sql<number>`count(*)`
    }).from(drivers).groupBy(drivers.status);

    // Workers by approval
    const workersApproved = await db.select({
      count: sql<number>`count(*)`
    }).from(workerSkills).where(eq(workerSkills.isApproved, true));
    const workersPending = await db.select({
      count: sql<number>`count(*)`
    }).from(workerSkills).where(eq(workerSkills.isApproved, false));

    return {
      totals: {
        users: Number(userCount.count),
        orders: Number(orderCount.count),
        drivers: Number(driverCount.count),
        workers: Number(workerCount.count),
        clients: Number(clientCount.count),
        jobs: Number(jobCount.count),
        products: Number(productCount.count),
        tickets: Number(ticketCount.count),
      },
      ordersByStatus: ordersByStatus.map(r => ({ name: r.status, value: Number(r.count) })),
      jobsByStatus: jobsByStatus.map(r => ({ name: r.status, value: Number(r.count) })),
      usersByRole: usersByRole.map(r => ({ name: r.role, value: Number(r.count) })),
      ticketsByStatus: ticketsByStatus.map(r => ({ name: r.status, value: Number(r.count) })),
      ticketsByPriority: ticketsByPriority.map(r => ({ name: r.priority, value: Number(r.count) })),
      userGrowth: userGrowth.map(r => ({ date: r.date, count: Number(r.count) })),
      jobsOverTime: jobsOverTime.map(r => ({ date: r.date, count: Number(r.count) })),
      driversByStatus: driversByStatus.map(r => ({ name: r.status, value: Number(r.count) })),
      workersByApproval: [
        { name: 'Approved', value: Number(workersApproved[0]?.count || 0) },
        { name: 'Pending', value: Number(workersPending[0]?.count || 0) },
      ],
    };
  }

  // ═══════════════════════════════════════════════
  // VEHICLE PRICING
  // ═══════════════════════════════════════════════

  async getVehiclePricing(): Promise<VehiclePricing[]> {
    return await db.select().from(vehiclePricing).orderBy(asc(vehiclePricing.id));
  }

  async getVehiclePricingByType(vehicleType: string): Promise<VehiclePricing | undefined> {
    const [pricing] = await db.select().from(vehiclePricing).where(eq(vehiclePricing.vehicleType, vehicleType));
    return pricing;
  }

  async createVehiclePricing(pricing: InsertVehiclePricing): Promise<VehiclePricing> {
    const [created] = await db.insert(vehiclePricing).values(pricing).returning();
    return created;
  }

  async updateVehiclePricing(id: number, data: Partial<InsertVehiclePricing>): Promise<VehiclePricing> {
    const [updated] = await db.update(vehiclePricing)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(vehiclePricing.id, id))
      .returning();
    return updated;
  }

  async deleteVehiclePricing(id: number): Promise<void> {
    await db.update(vehiclePricing).set({ isActive: false }).where(eq(vehiclePricing.id, id));
  }

  // ═══════════════════════════════════════════════
  // MANPOWER PRICING
  // ═══════════════════════════════════════════════

  async getManpowerPricing(): Promise<ManpowerPricing[]> {
    return await db.select().from(manpowerPricing).orderBy(asc(manpowerPricing.serviceCategory), asc(manpowerPricing.serviceName));
  }

  async getManpowerPricingByCode(code: string): Promise<ManpowerPricing | undefined> {
    const [pricing] = await db.select().from(manpowerPricing).where(eq(manpowerPricing.serviceCode, code));
    return pricing;
  }

  async getManpowerPricingByCategory(category: string): Promise<ManpowerPricing[]> {
    return await db.select().from(manpowerPricing)
      .where(eq(manpowerPricing.serviceCategory, category))
      .orderBy(asc(manpowerPricing.serviceName));
  }

  async createManpowerPricing(pricing: InsertManpowerPricing): Promise<ManpowerPricing> {
    const [created] = await db.insert(manpowerPricing).values(pricing).returning();
    return created;
  }

  async updateManpowerPricing(id: number, data: Partial<InsertManpowerPricing>): Promise<ManpowerPricing> {
    const [updated] = await db.update(manpowerPricing)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(manpowerPricing.id, id))
      .returning();
    return updated;
  }

  async deleteManpowerPricing(id: number): Promise<void> {
    await db.update(manpowerPricing).set({ isActive: false }).where(eq(manpowerPricing.id, id));
  }

  // ═══════════════════════════════════════════════
  // NOTIFICATIONS
  // ═══════════════════════════════════════════════

  async getNotifications(): Promise<Notification[]> {
    return await db.select().from(notifications).orderBy(desc(notifications.createdAt));
  }

  async getNotificationById(id: number): Promise<Notification | undefined> {
    const [notification] = await db.select().from(notifications).where(eq(notifications.id, id));
    return notification;
  }

  async getNotificationsForApp(app: string): Promise<Notification[]> {
    return await db.select().from(notifications)
      .where(and(
        eq(notifications.status, "sent"),
        sql`(${notifications.targetApp} = 'all' OR ${notifications.targetApp} = ${app})`
      ))
      .orderBy(desc(notifications.createdAt));
  }

  async createNotification(notification: InsertNotification): Promise<Notification> {
    const [created] = await db.insert(notifications).values(notification).returning();
    return created;
  }

  async updateNotification(id: number, data: Partial<InsertNotification>): Promise<Notification> {
    const [updated] = await db.update(notifications)
      .set(data)
      .where(eq(notifications.id, id))
      .returning();
    return updated;
  }

  async deleteNotification(id: number): Promise<void> {
    await db.delete(notificationReads).where(eq(notificationReads.notificationId, id));
    await db.delete(notifications).where(eq(notifications.id, id));
  }

  async markNotificationSent(id: number): Promise<Notification> {
    const [updated] = await db.update(notifications)
      .set({ status: "sent", sentAt: new Date() })
      .where(eq(notifications.id, id))
      .returning();
    return updated;
  }

  async markNotificationRead(notificationId: number, userId: number): Promise<NotificationRead> {
    const [existing] = await db.select()
      .from(notificationReads)
      .where(and(eq(notificationReads.notificationId, notificationId), eq(notificationReads.userId, userId)));

    if (existing) {
      return existing;
    }

    const [read] = await db.insert(notificationReads)
      .values({ notificationId, userId })
      .returning();

    return read;
  }

  async getUserNotifications(userId: number, app: string): Promise<Notification[]> {
    const sentNotifications = await this.getNotificationsForApp(app);

    const reads = await db.select({ notificationId: notificationReads.notificationId })
      .from(notificationReads)
      .where(eq(notificationReads.userId, userId));

    const readIds = new Set(reads.map((r) => r.notificationId));

    return sentNotifications.filter((notification) => {
      if (readIds.has(notification.id)) {
        return false;
      }

      if (!notification.targetUsers || notification.targetUsers === "all") {
        return true;
      }

      const targetUsers = notification.targetUsers
        .split(",")
        .map((part) => Number(part.trim()))
        .filter((id) => Number.isInteger(id) && id > 0);

      return targetUsers.includes(userId);
    });
  }
}

export const storage = new DatabaseStorage();