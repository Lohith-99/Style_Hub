const { z } = require('zod');

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().email('Valid email required').toLowerCase(),
  phone: z.string().trim().min(8, 'Valid phone number required').max(20),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  gender: z.enum(['MEN', 'WOMEN', 'KIDS', 'UNISEX']).optional(),
  dateOfBirth: z.string().optional().nullable(),
  marketingOptIn: z.boolean().optional().default(false)
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email required').toLowerCase(),
  password: z.string().min(1, 'Password is required')
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10).optional()
});

module.exports = {
  registerSchema,
  loginSchema,
  refreshSchema
};
