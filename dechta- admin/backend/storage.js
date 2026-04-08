import { db } from "./db";
import { users, products, orders, catalogItems, drivers, driverDocuments, workerSkills, workerDetails, walletTable, clients, jobs, supportTickets, vendorDocuments, workerDocuments, banners, appSettings, locationUpdates, vehiclePricing, manpowerPricing, notifications, notificationReads } from "./shared/schema";
import { eq, sql, and, asc, desc } from "drizzle-orm";
export class DatabaseStorage {
    async getUser(id) {
        const [user] = await db.select().from(users).where(eq(users.id, id));
        return user;
    }
    async getUserByEmail(email) {
        const [user] = await db.select().from(users).where(eq(users.email, email));
        return user;
    }
    async createUser(insertUser) {
        const [user] = await db.insert(users).values(insertUser).returning();
        return user;
    }
    async getProducts() {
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
    async getApprovedProducts() {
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
    async getPendingProducts() {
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
    async approveProduct(id) {
        const [updated] = await db.update(products)
            .set({ approvalStatus: "approved", rejectionReason: null })
            .where(eq(products.id, id))
            .returning();
        return updated;
    }
    async rejectProduct(id, reason) {
        const [updated] = await db.update(products)
            .set({ approvalStatus: "rejected", rejectionReason: reason })
            .where(eq(products.id, id))
            .returning();
        return updated;
    }
    async getProductsByVendor(vendorId) {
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
    async createProduct(product) {
        const [newProduct] = await db.insert(products).values(product).returning();
        return newProduct;
    }
    async getCatalogItems() {
        return await db.select().from(catalogItems);
    }
    async createCatalogItem(item) {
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
    async getStats(dateFilter) {
        const { startDate, endDate } = dateFilter || {};
        // Build date condition for users
        let userCount;
        if (startDate && endDate) {
            const [{ count }] = await db.select({ count: sql `count(*)`.mapWith(Number) })
                .from(users)
                .where(and(sql `${users.createdAt} >= ${startDate}`, sql `${users.createdAt} <= ${endDate}`));
            userCount = count;
        }
        else if (startDate) {
            const [{ count }] = await db.select({ count: sql `count(*)`.mapWith(Number) })
                .from(users)
                .where(sql `${users.createdAt} >= ${startDate}`);
            userCount = count;
        }
        else {
            const [{ count }] = await db.select({ count: sql `count(*)`.mapWith(Number) }).from(users);
            userCount = count;
        }
        const [{ count: orderCount }] = await db.select({ count: sql `count(*)`.mapWith(Number) }).from(orders);
        const recentUsers = await db.select({
            id: users.id,
            name: users.name,
            email: users.email,
            role: users.role
        }).from(users).orderBy(sql `${users.id} DESC`).limit(5);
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
            .orderBy(sql `${orders.id} DESC`)
            .limit(5);
        // Calculate previous period for trend comparison
        let previousPeriodUsers;
        if (startDate && endDate) {
            const periodMs = endDate.getTime() - startDate.getTime();
            const prevStart = new Date(startDate.getTime() - periodMs);
            const prevEnd = new Date(startDate.getTime() - 1);
            const [{ count: prevUserCount }] = await db.select({ count: sql `count(*)`.mapWith(Number) })
                .from(users)
                .where(and(sql `${users.createdAt} >= ${prevStart}`, sql `${users.createdAt} <= ${prevEnd}`));
            previousPeriodUsers = prevUserCount;
        }
        return { totalUsers: userCount, totalOrders: orderCount, recentUsers, recentOrders, previousPeriodUsers };
    }
    async getOrdersForBuyer(buyerId) {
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
    async getOrdersForVendor(vendorId) {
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
    async createOrder(order) {
        const [newOrder] = await db.insert(orders).values(order).returning();
        return newOrder;
    }
    // Drivers
    async getDrivers() {
        return await db.select().from(drivers).orderBy(sql `${drivers.id} DESC`);
    }
    async createDriver(driver) {
        const [newDriver] = await db.insert(drivers).values(driver).returning();
        return newDriver;
    }
    async updateDriverStatus(id, status) {
        const [updated] = await db.update(drivers)
            .set({ status: status })
            .where(eq(drivers.id, id))
            .returning();
        return updated;
    }
    async getDriverDocuments(driverId) {
        const [doc] = await db.select().from(driverDocuments).where(eq(driverDocuments.driverId, driverId));
        return doc;
    }
    async upsertDriverDocuments(driverId, docs) {
        const existing = await this.getDriverDocuments(driverId);
        if (existing) {
            const [updated] = await db.update(driverDocuments)
                .set(docs)
                .where(eq(driverDocuments.driverId, driverId))
                .returning();
            return updated;
        }
        const [created] = await db.insert(driverDocuments).values({ driverId, ...docs }).returning();
        return created;
    }
    // Manpower (worker_skills + worker_details)
    async getManpower(dateFilter) {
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
                .where(and(sql `${workerSkills.createdAt} >= ${startDate}`, sql `${workerSkills.createdAt} <= ${endDate}`))
                .orderBy(sql `${workerSkills.createdAt} DESC`);
        }
        else if (startDate) {
            rows = await query
                .where(sql `${workerSkills.createdAt} >= ${startDate}`)
                .orderBy(sql `${workerSkills.createdAt} DESC`);
        }
        else {
            rows = await query.orderBy(sql `${workerSkills.createdAt} DESC`);
        }
        return rows.map(r => ({
            ...r,
            status: r.isFrozen ? 'inactive' : (r.isApproved && r.isOnline ? 'available' : 'busy'),
        }));
    }
    async createManpower(worker, skillData) {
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
    async updateManpowerStatus(id, status) {
        const updates = {};
        if (status === 'available') {
            updates.isOnline = true;
            updates.isFrozen = false;
        }
        else if (status === 'busy') {
            updates.isOnline = false;
        }
        else if (status === 'inactive') {
            updates.isFrozen = true;
            updates.isOnline = false;
        }
        const [updated] = await db.update(workerSkills)
            .set({ ...updates, updatedAt: new Date() })
            .where(eq(workerSkills.id, id))
            .returning();
        return updated;
    }
    // Clients
    async getClients(dateFilter) {
        const { startDate, endDate } = dateFilter || {};
        if (startDate && endDate) {
            return await db.select().from(clients)
                .where(and(sql `${clients.createdAt} >= ${startDate}`, sql `${clients.createdAt} <= ${endDate}`))
                .orderBy(sql `${clients.id} DESC`);
        }
        else if (startDate) {
            return await db.select().from(clients)
                .where(sql `${clients.createdAt} >= ${startDate}`)
                .orderBy(sql `${clients.id} DESC`);
        }
        return await db.select().from(clients).orderBy(sql `${clients.id} DESC`);
    }
    async createClient(client) {
        const [newClient] = await db.insert(clients).values(client).returning();
        return newClient;
    }
    // Jobs
    async getJobs(dateFilter) {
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
                .where(and(sql `${jobs.createdAt} >= ${startDate}`, sql `${jobs.createdAt} <= ${endDate}`))
                .orderBy(sql `${jobs.id} DESC`);
        }
        else if (startDate) {
            return await db.select(baseSelect)
                .from(jobs)
                .innerJoin(clients, eq(jobs.clientId, clients.id))
                .where(sql `${jobs.createdAt} >= ${startDate}`)
                .orderBy(sql `${jobs.id} DESC`);
        }
        return await db.select(baseSelect)
            .from(jobs)
            .innerJoin(clients, eq(jobs.clientId, clients.id))
            .orderBy(sql `${jobs.id} DESC`);
    }
    async createJob(job) {
        const [newJob] = await db.insert(jobs).values(job).returning();
        return newJob;
    }

    async getOpsOrders(dateFilter) {
        const baseSelect = {
            id: orders.id,
            buyerId: orders.buyerId,
            productId: orders.productId,
            quantity: orders.quantity,
            status: orders.status,
            assignedDriverId: orders.assignedDriverId,
            product: {
                id: products.id,
                price: products.price,
                name: catalogItems.name,
                category: catalogItems.category,
                vendorId: products.vendorId
            },
            buyer: {
                id: users.id,
                name: users.name,
                phone: users.phone,
                email: users.email
            }
        };

        const query = db.select(baseSelect)
            .from(orders)
            .innerJoin(products, eq(orders.productId, products.id))
            .innerJoin(catalogItems, eq(products.catalogItemId, catalogItems.id))
            .innerJoin(users, eq(orders.buyerId, users.id))
            .orderBy(sql`${orders.id} DESC`);

        const rows = await query;
        const allUsers = await db.select().from(users).where(eq(users.role, 'vendor'));
        const allDrivers = await db.select().from(drivers);
        
        return rows.map(r => {
            const vendor = allUsers.find(u => u.id === r.product.vendorId);
            const driver = allDrivers.find(d => d.id === r.assignedDriverId);
            return {
                ...r,
                vendor: vendor ? { id: vendor.id, name: vendor.name, phone: vendor.phone } : null,
                driver: driver ? { id: driver.id, name: driver.name, phone: driver.phone } : null
            };
        });
    }

    async updateOrderStatus(id, status) {
        const [updated] = await db.update(orders)
            .set({ status: status })
            .where(eq(orders.id, id))
            .returning();
        return updated;
    }

    async assignOrderDriver(orderId, driverId) {
        const [updated] = await db.update(orders)
            .set({ assignedDriverId: driverId })
            .where(eq(orders.id, orderId))
            .returning();
        return updated;
    }
    async updateJobStatus(id, status) {
        const [updated] = await db.update(jobs)
            .set({ status: status })
            .where(eq(jobs.id, id))
            .returning();
        return updated;
    }
    async assignJobDriver(jobId, driverId) {
        const [updated] = await db.update(jobs)
            .set({ assignedDriverId: driverId })
            .where(eq(jobs.id, jobId))
            .returning();
        return updated;
    }
    async assignJobWorker(jobId, workerId) {
        const [updated] = await db.update(jobs)
            .set({ assignedWorkerId: workerId })
            .where(eq(jobs.id, jobId))
            .returning();
        return updated;
    }
    // Support
    async getSupportTickets() {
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
            .orderBy(sql `${supportTickets.id} DESC`);
    }
    async createSupportTicket(ticket) {
        const [newTicket] = await db.insert(supportTickets).values(ticket).returning();
        return newTicket;
    }
    async updateTicketStatus(id, status) {
        const [updated] = await db.update(supportTickets)
            .set({ status: status, updatedAt: sql `CURRENT_TIMESTAMP` })
            .where(eq(supportTickets.id, id))
            .returning();
        return updated;
    }
    // Onboarding - Vendors
    async getPendingVendors() {
        return await db.select().from(users)
            .where(and(eq(users.role, "vendor"), eq(users.verificationStatus, "pending")))
            .orderBy(sql `${users.id} DESC`);
    }
    async getAllVendorsWithStatus() {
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
            totalProducts: sql `count(${products.id})`.mapWith(Number),
        })
            .from(users)
            .leftJoin(products, eq(products.vendorId, users.id))
            .where(eq(users.role, "vendor"))
            .groupBy(users.id)
            .orderBy(sql `${users.id} DESC`);
        return rows;
    }
    async getVendorDocuments(vendorId) {
        const [doc] = await db.select().from(vendorDocuments).where(eq(vendorDocuments.vendorId, vendorId));
        return doc;
    }
    async upsertVendorDocuments(vendorId, docs) {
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
    async verifyVendor(id) {
        const [updated] = await db.update(users)
            .set({ verificationStatus: "verified", rejectionReason: null })
            .where(eq(users.id, id))
            .returning();
        return updated;
    }
    async rejectVendor(id, reason) {
        const [updated] = await db.update(users)
            .set({ verificationStatus: "rejected", rejectionReason: reason })
            .where(eq(users.id, id))
            .returning();
        return updated;
    }
    // Onboarding - Manpower
    async getPendingManpower() {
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
            .orderBy(sql `${workerSkills.createdAt} DESC`);
        return rows.map(r => ({
            ...r,
            verificationStatus: 'pending',
        }));
    }
    async getAllManpowerWithStatus() {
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
            .orderBy(sql `${workerSkills.createdAt} DESC`);
        return rows.map(r => ({
            ...r,
            verificationStatus: r.isApproved ? 'verified' : (r.isFrozen ? 'rejected' : 'pending'),
        }));
    }
    async getManpowerDocuments(workerId) {
        const [doc] = await db.select().from(workerDocuments).where(eq(workerDocuments.workerId, workerId));
        return doc;
    }
    async upsertManpowerDocuments(workerId, docs) {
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
    async verifyManpowerWorker(id) {
        const [updated] = await db.update(workerSkills)
            .set({ isApproved: true, isFrozen: false, updatedAt: new Date() })
            .where(eq(workerSkills.id, id))
            .returning();
        return updated;
    }
    async rejectManpowerWorker(id, reason) {
        const [updated] = await db.update(workerSkills)
            .set({ isFrozen: true, isApproved: false, updatedAt: new Date() })
            .where(eq(workerSkills.id, id))
            .returning();
        return updated;
    }
    // Settings
    async getSetting(key) {
        const [row] = await db.select().from(appSettings).where(eq(appSettings.key, key));
        return row?.value ?? null;
    }
    async upsertSetting(key, value) {
        const existing = await db.select().from(appSettings).where(eq(appSettings.key, key));
        if (existing.length > 0) {
            const [updated] = await db.update(appSettings).set({ value, updatedAt: new Date() }).where(eq(appSettings.key, key)).returning();
            return updated;
        }
        const [created] = await db.insert(appSettings).values({ key, value }).returning();
        return created;
    }
    // Banners
    async getBanners() {
        return await db.select().from(banners).orderBy(asc(banners.displayOrder), desc(banners.id));
    }
    async getActiveBanners(page) {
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
    async getBanner(id) {
        const [banner] = await db.select().from(banners).where(eq(banners.id, id));
        return banner;
    }
    async createBanner(banner) {
        const [newBanner] = await db.insert(banners).values(banner).returning();
        return newBanner;
    }
    async updateBanner(id, data) {
        const [updated] = await db.update(banners).set(data).where(eq(banners.id, id)).returning();
        return updated;
    }
    async deleteBanner(id) {
        await db.delete(banners).where(eq(banners.id, id));
    }
    // ═══════════════════════════════════════════════
    // LOCATION TRACKING
    // ═══════════════════════════════════════════════
    async upsertLocation(data) {
        // Delete old location for this entity, insert new one
        await db.delete(locationUpdates).where(and(eq(locationUpdates.entityType, data.entityType), eq(locationUpdates.entityId, data.entityId)));
        const [loc] = await db.insert(locationUpdates).values(data).returning();
        return loc;
    }
    async getLatestLocations() {
        return await db.select().from(locationUpdates).orderBy(desc(locationUpdates.updatedAt));
    }
    // ═══════════════════════════════════════════════
    // ANALYTICS
    // ═══════════════════════════════════════════════
    async getAnalytics() {
        // Total counts
        const [userCount] = await db.select({ count: sql `count(*)` }).from(users);
        const [orderCount] = await db.select({ count: sql `count(*)` }).from(orders);
        const [driverCount] = await db.select({ count: sql `count(*)` }).from(drivers);
        const [workerCount] = await db.select({ count: sql `count(*)` }).from(workerSkills);
        const [clientCount] = await db.select({ count: sql `count(*)` }).from(clients);
        const [jobCount] = await db.select({ count: sql `count(*)` }).from(jobs);
        const [productCount] = await db.select({ count: sql `count(*)` }).from(products);
        const [ticketCount] = await db.select({ count: sql `count(*)` }).from(supportTickets);
        // Orders by status
        const ordersByStatus = await db.select({
            status: orders.status,
            count: sql `count(*)`
        }).from(orders).groupBy(orders.status);
        // Jobs by status
        const jobsByStatus = await db.select({
            status: jobs.status,
            count: sql `count(*)`
        }).from(jobs).groupBy(jobs.status);
        // Users by role
        const usersByRole = await db.select({
            role: users.role,
            count: sql `count(*)`
        }).from(users).groupBy(users.role);
        // Tickets by status
        const ticketsByStatus = await db.select({
            status: supportTickets.status,
            count: sql `count(*)`
        }).from(supportTickets).groupBy(supportTickets.status);
        // Tickets by priority
        const ticketsByPriority = await db.select({
            priority: supportTickets.priority,
            count: sql `count(*)`
        }).from(supportTickets).groupBy(supportTickets.priority);
        // Recent registrations (daily for last 30 days)
        const userGrowth = await db.select({
            date: sql `to_char(created_at, 'YYYY-MM-DD')`,
            count: sql `count(*)`
        }).from(users)
            .where(sql `created_at >= NOW() - INTERVAL '30 days'`)
            .groupBy(sql `to_char(created_at, 'YYYY-MM-DD')`)
            .orderBy(sql `to_char(created_at, 'YYYY-MM-DD')`);
        // Jobs over time (daily for last 30 days)
        const jobsOverTime = await db.select({
            date: sql `to_char(created_at, 'YYYY-MM-DD')`,
            count: sql `count(*)`
        }).from(jobs)
            .where(sql `created_at >= NOW() - INTERVAL '30 days'`)
            .groupBy(sql `to_char(created_at, 'YYYY-MM-DD')`)
            .orderBy(sql `to_char(created_at, 'YYYY-MM-DD')`);
        // Drivers by status
        const driversByStatus = await db.select({
            status: drivers.status,
            count: sql `count(*)`
        }).from(drivers).groupBy(drivers.status);
        // Workers by approval
        const workersApproved = await db.select({
            count: sql `count(*)`
        }).from(workerSkills).where(eq(workerSkills.isApproved, true));
        const workersPending = await db.select({
            count: sql `count(*)`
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
    async getVehiclePricing() {
        return await db.select().from(vehiclePricing).orderBy(asc(vehiclePricing.id));
    }
    async getVehiclePricingByType(vehicleType) {
        const [pricing] = await db.select().from(vehiclePricing).where(eq(vehiclePricing.vehicleType, vehicleType));
        return pricing;
    }
    async createVehiclePricing(pricing) {
        const [created] = await db.insert(vehiclePricing).values(pricing).returning();
        return created;
    }
    async updateVehiclePricing(id, data) {
        const [updated] = await db.update(vehiclePricing)
            .set({ ...data, updatedAt: new Date() })
            .where(eq(vehiclePricing.id, id))
            .returning();
        return updated;
    }
    async deleteVehiclePricing(id) {
        await db.update(vehiclePricing).set({ isActive: false }).where(eq(vehiclePricing.id, id));
    }
    // ═══════════════════════════════════════════════
    // MANPOWER PRICING
    // ═══════════════════════════════════════════════
    async getManpowerPricing() {
        return await db.select().from(manpowerPricing).orderBy(asc(manpowerPricing.serviceCategory), asc(manpowerPricing.serviceName));
    }
    async getManpowerPricingByCode(code) {
        const [pricing] = await db.select().from(manpowerPricing).where(eq(manpowerPricing.serviceCode, code));
        return pricing;
    }
    async getManpowerPricingByCategory(category) {
        return await db.select().from(manpowerPricing)
            .where(eq(manpowerPricing.serviceCategory, category))
            .orderBy(asc(manpowerPricing.serviceName));
    }
    async createManpowerPricing(pricing) {
        const [created] = await db.insert(manpowerPricing).values(pricing).returning();
        return created;
    }
    async updateManpowerPricing(id, data) {
        const [updated] = await db.update(manpowerPricing)
            .set({ ...data, updatedAt: new Date() })
            .where(eq(manpowerPricing.id, id))
            .returning();
        return updated;
    }
    async deleteManpowerPricing(id) {
        await db.update(manpowerPricing).set({ isActive: false }).where(eq(manpowerPricing.id, id));
    }
    // ═══════════════════════════════════════════════
    // NOTIFICATIONS
    // ═══════════════════════════════════════════════
    async getNotifications() {
        return await db.select().from(notifications).orderBy(desc(notifications.createdAt));
    }
    async getNotificationById(id) {
        const [notification] = await db.select().from(notifications).where(eq(notifications.id, id));
        return notification;
    }
    async getNotificationsForApp(app) {
        return await db.select().from(notifications)
            .where(and(eq(notifications.status, "sent"), sql `(${notifications.targetApp} = 'all' OR ${notifications.targetApp} = ${app})`))
            .orderBy(desc(notifications.createdAt));
    }
    async createNotification(notification) {
        const [created] = await db.insert(notifications).values(notification).returning();
        return created;
    }
    async updateNotification(id, data) {
        const [updated] = await db.update(notifications)
            .set(data)
            .where(eq(notifications.id, id))
            .returning();
        return updated;
    }
    async deleteNotification(id) {
        await db.delete(notificationReads).where(eq(notificationReads.notificationId, id));
        await db.delete(notifications).where(eq(notifications.id, id));
    }
    async markNotificationSent(id) {
        const [updated] = await db.update(notifications)
            .set({ status: "sent", sentAt: new Date() })
            .where(eq(notifications.id, id))
            .returning();
        return updated;
    }
    async markNotificationRead(notificationId, userId) {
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
    async getUserNotifications(userId, app) {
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
