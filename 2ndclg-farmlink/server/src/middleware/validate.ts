import { body, param, query, validationResult, ValidationChain } from 'express-validator';
import { Request, Response, NextFunction } from 'express';

export function validate(validations: ValidationChain[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    await Promise.all(validations.map((v) => v.run(req)));
    const errors = validationResult(req);
    if (errors.isEmpty()) return next();
    const first = errors.array()[0];
    res.status(400).json({
      success: false,
      message: first.msg,
      errorCode: 'VALIDATION_ERROR',
      timestamp: new Date().toISOString(),
    });
  };
}

export const registerValidation = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('email').isEmail().withMessage('Valid email is required'),
  body('phone').trim().notEmpty().withMessage('Phone is required'),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('role').isIn(['FARMER', 'FPO', 'BUYER']).withMessage('Invalid role'),
  body('village').optional().trim(),
  body('district').optional().trim(),
  body('state').optional().trim(),
];

export const loginValidation = [
  body('email').isEmail().withMessage('Valid email is required'),
  body('password').notEmpty().withMessage('Password is required'),
];

export const farmValidation = [
  body('name').optional().trim(),
  body('location').optional().trim(),
  body('village').optional().trim(),
  body('district').optional().trim(),
  body('state').optional().trim(),
  body('latitude').optional().isFloat().withMessage('Latitude must be a number'),
  body('longitude').optional().isFloat().withMessage('Longitude must be a number'),
  body('totalAcreage').optional().isFloat({ min: 0 }).withMessage('Acreage must be positive'),
  body('soilType').optional().trim(),
  body('irrigationType').optional().trim(),
  body('waterSource').optional().trim(),
  body('organicCertified').optional().isBoolean(),
];

export const produceValidation = [
  body('cropName').trim().notEmpty().withMessage('Crop name is required'),
  body('quantity').isFloat({ min: 0.1 }).withMessage('Quantity must be positive'),
  body('expectedPrice').optional().isFloat({ min: 0 }),
  body('minimumPrice').optional().isFloat({ min: 0 }),
  body('harvestDate').optional().isISO8601(),
  body('location').optional().trim(),
  body('description').optional().trim(),
  body('images').optional().isArray(),
];
