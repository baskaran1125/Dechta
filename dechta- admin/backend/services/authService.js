import { storage } from "../storage";
export class AuthService {
    async register(data) {
        const existingUser = await storage.getUserByEmail(data.email);
        if (existingUser) {
            throw new Error("Email already exists");
        }
        return await storage.createUser(data);
    }
    async login(email, password) {
        const user = await storage.getUserByEmail(email);
        if (!user || user.password !== password) {
            throw new Error("Invalid email or password");
        }
        return user;
    }
    async getMe(userId) {
        const user = await storage.getUser(userId);
        if (!user) {
            throw new Error("User not found");
        }
        return user;
    }
}
export const authService = new AuthService();
