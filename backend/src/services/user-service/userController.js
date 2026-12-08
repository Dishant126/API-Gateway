import { ServiceUser } from '../../models/ServiceUser.js';
import { AppError, asyncHandler } from '../../middleware/errorHandler.js';

export const listUsers = asyncHandler(async (req, res) => {
  const { department, status, search } = req.query;
  const filter = {};
  if (department) filter.department = department;
  if (status) filter.status = status;
  if (search) {
    filter.$or = [
      { fullName: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];
  }

  const users = await ServiceUser.find(filter).sort({ createdAt: -1 }).lean();
  res.json({
    success: true,
    service: 'user-service',
    count: users.length,
    data: users,
  });
});

export const getUserById = asyncHandler(async (req, res) => {
  const user = await ServiceUser.findById(req.params.id).lean();
  if (!user) {
    throw new AppError('User profile not found', 404, 'USER_NOT_FOUND');
  }
  res.json({ success: true, service: 'user-service', data: user });
});

export const createUser = asyncHandler(async (req, res) => {
  const { fullName, email, department, role, status } = req.body;
  const user = await ServiceUser.create({ fullName, email, department, role, status });
  res.status(201).json({ success: true, service: 'user-service', data: user });
});

export const updateUser = asyncHandler(async (req, res) => {
  const allowed = {};
  for (const key of ['fullName', 'email', 'department', 'role', 'status']) {
    if (req.body[key] !== undefined) allowed[key] = req.body[key];
  }

  const user = await ServiceUser.findByIdAndUpdate(req.params.id, allowed, {
    new: true,
    runValidators: true,
  });
  if (!user) {
    throw new AppError('User profile not found', 404, 'USER_NOT_FOUND');
  }
  res.json({ success: true, service: 'user-service', data: user });
});

export const deleteUser = asyncHandler(async (req, res) => {
  const user = await ServiceUser.findByIdAndDelete(req.params.id);
  if (!user) {
    throw new AppError('User profile not found', 404, 'USER_NOT_FOUND');
  }
  res.json({ success: true, service: 'user-service', message: 'User profile deleted', data: user });
});
