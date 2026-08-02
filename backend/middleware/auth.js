import jwt from 'jsonwebtoken';
import User from '../models/User.js';

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

function verifyToken(token) {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  return decoded.id;
}

/** Requires a valid Bearer JWT. Sets req.userId. */
export const protect = async (req, res, next) => {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: 'Not authorized to access this route' });
    }

    try {
      req.userId = verifyToken(token);
      next();
    } catch {
      return res.status(401).json({ success: false, message: 'Token is not valid' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Optional auth — if Bearer JWT is present and valid, sets req.userId.
 * Invalid tokens still return 401 so the client can clear stale sessions.
 * Missing tokens are allowed through (public access).
 */
export const optionalProtect = async (req, res, next) => {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      req.userId = undefined;
      return next();
    }

    try {
      req.userId = verifyToken(token);
      return next();
    } catch {
      return res.status(401).json({ success: false, message: 'Token is not valid' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE,
  });
};

export const sendTokenResponse = async (user, statusCode, res) => {
  const token = generateToken(user.id);

  // Convert PostgreSQL user object to response format
  const userData = await User.getUserResponse(user);

  res.status(statusCode).json({
    success: true,
    token,
    user: userData,
  });
};
