import jwt from "jsonwebtoken";

function getJwtSecret() {
  return process.env.JWT_SECRET || "saung_pete_cina_secret_key_2026_super_secure";
}

export const authenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Sesi login diperlukan. Silakan masuk terlebih dahulu.",
    });
  }

  const token = authHeader.split(" ")[1]?.trim();
  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Token autentikasi tidak ditemukan.",
    });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      message: "Sesi login tidak valid atau telah kedaluwarsa. Silakan login kembali.",
    });
  }
};

export const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "Akses ditolak. Anda tidak memiliki izin untuk fitur ini.",
      });
    }
    next();
  };
};
