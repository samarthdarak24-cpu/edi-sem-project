import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight, Eye, EyeOff, Mail, Lock, User, Phone, MapPin,
  Building, FileText, Leaf, Globe, Shield, CheckCircle
} from 'lucide-react';
import { register as apiRegister } from '../system/api-client';
import { LANGUAGES, LANGUAGE_NAMES, setLang, type Lang } from '../i18n';

type UserRole = 'farmer' | 'fpo' | 'buyer';

interface FormField {
  name: string;
  label: string;
  type: string;
  icon: React.ReactNode;
  placeholder: string;
  required?: boolean;
  options?: string[];
}

const stateOptions = [
  'Maharashtra', 'Karnataka', 'Madhya Pradesh', 'Gujarat', 'Rajasthan', 
  'Punjab', 'Haryana', 'Uttar Pradesh', 'Tamil Nadu', 'Andhra Pradesh'
];

const businessTypeOptions = [
  'Retailer', 'Wholesaler', 'Exporter', 'Processor', 'Restaurant Chain', 'Supermarket'
];

const formFields: Record<UserRole, FormField[]> = {
  farmer: [
    { name: 'fullName', label: 'Full Name', type: 'text', icon: <User />, placeholder: 'Enter your full name', required: true },
    { name: 'mobile', label: 'Mobile Number', type: 'tel', icon: <Phone />, placeholder: '+91 Enter mobile number', required: true },
    { name: 'email', label: 'Email', type: 'email', icon: <Mail />, placeholder: 'Enter your email', required: true },
    { name: 'village', label: 'Village / City', type: 'text', icon: <MapPin />, placeholder: 'Enter your village or city', required: true },
    { name: 'state', label: 'State', type: 'select', icon: <MapPin />, placeholder: 'Select your state', required: true, options: stateOptions },
    { name: 'district', label: 'District', type: 'text', icon: <MapPin />, placeholder: 'E.g., Pune (used for nearest-buyer matching)' },
    { name: 'gender', label: 'Gender (optional)', type: 'select', icon: <User />, placeholder: 'Prefer not to say', options: ['Female', 'Male', 'Other', 'Prefer not to say'] },
    { name: 'landHectares', label: 'Land size in hectares (optional)', type: 'number', icon: <Leaf />, placeholder: 'E.g., 1.5' },
    { name: 'mainCrop', label: 'Main Crop', type: 'text', icon: <Leaf />, placeholder: 'E.g., Wheat, Rice, Cotton', required: true },
    { name: 'password', label: 'Password', type: 'password', icon: <Lock />, placeholder: 'Create a password (min 8 characters)', required: true },
    { name: 'confirmPassword', label: 'Confirm Password', type: 'password', icon: <Lock />, placeholder: 'Confirm your password', required: true },
  ],
  fpo: [
    { name: 'fpoName', label: 'FPO Name', type: 'text', icon: <Building />, placeholder: 'Enter FPO name', required: true },
    { name: 'contactPerson', label: 'Contact Person', type: 'text', icon: <User />, placeholder: 'Enter contact person name', required: true },
    { name: 'mobile', label: 'Mobile Number', type: 'tel', icon: <Phone />, placeholder: '+91 Enter mobile number', required: true },
    { name: 'email', label: 'Email', type: 'email', icon: <Mail />, placeholder: 'Enter email address', required: true },
    { name: 'registrationNumber', label: 'Registration Number', type: 'text', icon: <FileText />, placeholder: 'Enter FPO registration number', required: true },
    { name: 'location', label: 'Location', type: 'text', icon: <MapPin />, placeholder: 'Enter FPO headquarters location', required: true },
    { name: 'state', label: 'State', type: 'select', icon: <MapPin />, placeholder: 'Select state', required: true, options: stateOptions },
    { name: 'password', label: 'Password', type: 'password', icon: <Lock />, placeholder: 'Create a password (min 8 characters)', required: true },
    { name: 'confirmPassword', label: 'Confirm Password', type: 'password', icon: <Lock />, placeholder: 'Confirm your password', required: true },
  ],
  buyer: [
    { name: 'businessName', label: 'Business Name', type: 'text', icon: <Building />, placeholder: 'Enter business name', required: true },
    { name: 'contactPerson', label: 'Contact Person', type: 'text', icon: <User />, placeholder: 'Enter contact person name', required: true },
    { name: 'mobile', label: 'Mobile Number', type: 'tel', icon: <Phone />, placeholder: '+91 Enter mobile number', required: true },
    { name: 'email', label: 'Email', type: 'email', icon: <Mail />, placeholder: 'Enter email address', required: true },
    { name: 'businessType', label: 'Business Type', type: 'select', icon: <Building />, placeholder: 'Select business type', required: true, options: businessTypeOptions },
    { name: 'location', label: 'Location', type: 'text', icon: <MapPin />, placeholder: 'Enter business location', required: true },
    { name: 'state', label: 'State', type: 'select', icon: <MapPin />, placeholder: 'Select state', required: true, options: stateOptions },
    { name: 'password', label: 'Password', type: 'password', icon: <Lock />, placeholder: 'Create a password (min 8 characters)', required: true },
    { name: 'confirmPassword', label: 'Confirm Password', type: 'password', icon: <Lock />, placeholder: 'Confirm your password', required: true },
  ],
};
const roleHeadlines = {
  farmer: {
    title: 'Create your account',
    description: 'Set up your KisanNexus account to find buyers and manage your produce.',
  },
  fpo: {
    title: 'Register your FPO',
    description: 'Manage your members, aggregate produce, and connect with buyers.',
  },
  buyer: {
    title: 'Create your buyer account',
    description: 'Find the crops, quantities and suppliers you need.',
  },
};

export const CompleteRegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialRole = (searchParams.get('role') as UserRole) || 'farmer';
  
  const [role, setRole] = useState<UserRole>(initialRole);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [language, setLanguage] = useState<Lang>('en');
  const [showLanguageDropdown, setShowLanguageDropdown] = useState(false);
  const [agreeToTerms, setAgreeToTerms] = useState(false);
  const [shareAnalytics, setShareAnalytics] = useState(false);
  const [storeChatLogs, setStoreChatLogs] = useState(false);
  // U-11: optional SHG / women-farmer tag, never bundled with required fields.
  const [shgMember, setShgMember] = useState(false);

  const [formData, setFormData] = useState<Record<string, string>>({});

  const currentFields = formFields[role];
  const headlines = roleHeadlines[role];

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!agreeToTerms) {
      alert('Please agree to the Terms and Privacy Policy');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      alert('Passwords do not match');
      return;
    }

    if (formData.password && formData.password.length < 8) {
      alert('Password must be at least 8 characters');
      return;
    }

    setIsLoading(true);

    const roleMap: Record<string, string> = { farmer: 'FARMER', fpo: 'FPO', buyer: 'BUYER' };
    
    try {
      const { token, user } = await apiRegister(
        formData.fullName || formData.fpoName || formData.businessName || '',
        formData.email,
        formData.password,
        roleMap[role],
        formData.mobile,
        {
          language,
          state: formData.state || '',
          district: formData.district || formData.village || formData.location || '',
          gender: formData.gender || undefined,
          shg_member: role === 'farmer' ? shgMember : undefined,
          land_hectares: formData.landHectares ? Number(formData.landHectares) : undefined,
          consents: [
            { purpose: 'marketplace', granted: true, language },
            { purpose: 'analytics', granted: shareAnalytics, language },
            { purpose: 'chat_logs', granted: storeChatLogs, language },
          ],
        },
      );

      localStorage.setItem('kn_user', JSON.stringify(user));
      localStorage.setItem('kn_role', user.role.toLowerCase());

      navigate(`/${role}/dashboard`);
    } catch (err: any) {
      alert(err.message || 'Registration failed');
    } finally {
      setIsLoading(false);
    }
  };

  const handleInputChange = (name: string, value: string) => {
    setFormData({ ...formData, [name]: value });
  };

  const handleRoleChange = (newRole: UserRole) => {
    setRole(newRole);
    setFormData({});
  };

  return (
    <div className="min-h-screen bg-[#f5f4f0] flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6 }}
        className="w-full max-w-5xl bg-white rounded-3xl shadow-2xl overflow-hidden"
      >
        <div className="p-8 lg:p-12">
          {/* Language Selector */}
          <div className="flex justify-end mb-8">
            <div className="relative">
              <button
                onClick={() => setShowLanguageDropdown(!showLanguageDropdown)}
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-gray-50 text-sm text-gray-700 hover:bg-gray-100 transition-all border border-gray-200"
              >
                <Globe className="w-4 h-4" />
                <span>{LANGUAGE_NAMES[language]}</span>
                <motion.span 
                  animate={{ rotate: showLanguageDropdown ? 180 : 0 }}
                  className="text-xs transition-transform"
                >
                  ▾
                </motion.span>
              </button>
              
              <AnimatePresence>
                {showLanguageDropdown && (
                  <motion.div
                    initial={{ opacity: 0, y: -10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.95 }}
                    className="absolute right-0 mt-2 w-40 bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden z-50"
                  >
                    {LANGUAGES.map((code) => (
                      <button
                        key={code}
                        onClick={() => {
                          setLanguage(code);
                          setLang(code);
                          setShowLanguageDropdown(false);
                        }}
                        className="w-full text-left px-4 py-3 text-sm hover:bg-gray-50 transition-colors flex items-center justify-between"
                      >
                        <span>{LANGUAGE_NAMES[code]}</span>
                        {language === code && <CheckCircle className="w-4 h-4 text-[#1a4a2e]" />}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
          {/* Logo & Branding */}
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.6 }}
            className="mb-8"
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-12 h-12 rounded-xl bg-[#1a4a2e] flex items-center justify-center shadow-md">
                <Leaf className="w-6 h-6 text-[#D7F45B]" strokeWidth={2} />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-[#1a4a2e]">KisanNexus</h2>
                <p className="text-xs text-gray-500 font-medium">Connecting Farms to Better Markets</p>
              </div>
            </div>
          </motion.div>

          {/* Role Selector */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.6 }}
            className="mb-8"
          >
            <div className="flex bg-gray-50 rounded-2xl p-1 border border-gray-200">
              {(['farmer', 'fpo', 'buyer'] as UserRole[]).map((r) => (
                <button
                  key={r}
                  onClick={() => handleRoleChange(r)}
                  className={`flex-1 py-3 px-4 rounded-xl text-sm font-semibold transition-all duration-300 ${
                    role === r
                      ? 'bg-[#D7F45B] text-[#1a4a2e] shadow-sm'
                      : 'text-gray-600 hover:text-gray-800'
                  }`}
                >
                  {r.charAt(0).toUpperCase() + r.slice(1)}
                </button>
              ))}
            </div>
          </motion.div>

          {/* Page Title */}
          <motion.div
            key={`title-${role}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.4 }}
            className="mb-8"
          >
            <h3 className="text-3xl font-bold text-gray-900 mb-2">{headlines.title}</h3>
            <p className="text-gray-600">{headlines.description}</p>
          </motion.div>

          {/* Registration Form */}
          <form onSubmit={handleRegister} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {currentFields.map((field, index) => (
                <motion.div
                  key={field.name}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.4 + index * 0.05, duration: 0.4 }}
                  className={field.name.includes('password') ? 'md:col-span-2' : ''}
                >
                  <div className="relative">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400">
                      {field.icon}
                    </div>
                    {field.type === 'select' ? (
                      <select
                        value={formData[field.name] || ''}
                        onChange={(e) => handleInputChange(field.name, e.target.value)}
                        className="w-full h-14 pl-12 pr-4 rounded-xl border border-gray-300 bg-white text-gray-900 focus:border-[#1a4a2e] focus:ring-2 focus:ring-[#1a4a2e]/20 transition-all outline-none appearance-none"
                        required={field.required}
                      >
                        <option value="">{field.placeholder}</option>
                        {field.options?.map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={
                          field.type === 'password'
                            ? field.name === 'password'
                              ? showPassword ? 'text' : 'password'
                              : showConfirmPassword ? 'text' : 'password'
                            : field.type
                        }
                        placeholder={field.placeholder}
                        value={formData[field.name] || ''}
                        onChange={(e) => handleInputChange(field.name, e.target.value)}
                        className="w-full h-14 pl-12 pr-12 rounded-xl border border-gray-300 bg-white text-gray-900 placeholder:text-gray-400 focus:border-[#1a4a2e] focus:ring-2 focus:ring-[#1a4a2e]/20 transition-all outline-none"
                        required={field.required}
                        minLength={field.type === 'password' ? 8 : undefined}
                      />
                    )}
                    {field.type === 'password' && (
                      <button
                        type="button"
                        onClick={() =>
                          field.name === 'password'
                            ? setShowPassword(!showPassword)
                            : setShowConfirmPassword(!showConfirmPassword)
                        }
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                      >
                        {(field.name === 'password' ? showPassword : showConfirmPassword) ? (
                          <EyeOff className="w-5 h-5" />
                        ) : (
                          <Eye className="w-5 h-5" />
                        )}
                      </button>
                    )}
                  </div>
                </motion.div>
              ))}
            </div>
            {/* Terms & Privacy */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.8, duration: 0.6 }}
              className="pt-4"
            >
              <label className="flex items-start gap-3 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={agreeToTerms}
                  onChange={(e) => setAgreeToTerms(e.target.checked)}
                  className="w-5 h-5 mt-0.5 rounded border-2 border-gray-300 text-[#1a4a2e] focus:ring-[#1a4a2e] focus:ring-2"
                />
                <span className="text-sm text-gray-600 leading-relaxed">
                  I agree to the{' '}
                  <button type="button" className="text-[#1a4a2e] font-semibold hover:underline">
                    Terms and Conditions
                  </button>{' '}
                  and{' '}
                  <button type="button" className="text-[#1a4a2e] font-semibold hover:underline">
                    Privacy Policy
                  </button>
                </span>
              </label>

              {/* DPDP: granular, optional consent — never bundled with the terms. */}
              <label className="flex items-start gap-3 cursor-pointer group mt-3">
                <input
                  type="checkbox"
                  checked={shareAnalytics}
                  onChange={(e) => setShareAnalytics(e.target.checked)}
                  className="w-5 h-5 mt-0.5 rounded border-2 border-gray-300 text-[#1a4a2e] focus:ring-[#1a4a2e] focus:ring-2"
                />
                <span className="text-sm text-gray-600 leading-relaxed">
                  Share anonymised usage data to improve the platform (optional)
                </span>
              </label>
              <label className="flex items-start gap-3 cursor-pointer group mt-2">
                <input
                  type="checkbox"
                  checked={storeChatLogs}
                  onChange={(e) => setStoreChatLogs(e.target.checked)}
                  className="w-5 h-5 mt-0.5 rounded border-2 border-gray-300 text-[#1a4a2e] focus:ring-[#1a4a2e] focus:ring-2"
                />
                <span className="text-sm text-gray-600 leading-relaxed">
                  Store my assistant chat messages to improve answers (optional)
                </span>
              </label>
              {role === 'farmer' && (
                <label className="flex items-start gap-3 cursor-pointer group mt-2">
                  <input
                    type="checkbox"
                    checked={shgMember}
                    onChange={(e) => setShgMember(e.target.checked)}
                    className="w-5 h-5 mt-0.5 rounded border-2 border-gray-300 text-[#1a4a2e] focus:ring-[#1a4a2e] focus:ring-2"
                  />
                  <span className="text-sm text-gray-600 leading-relaxed">
                    I am a member of an SHG / women-farmer group (optional) — used only to
                    surface relevant schemes and training.
                  </span>
                </label>
              )}
            </motion.div>

            {/* Register Button */}
            <motion.button
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.9, duration: 0.6 }}
              type="submit"
              disabled={isLoading || !agreeToTerms}
              className="w-full h-14 bg-[#1a4a2e] text-white rounded-xl font-semibold flex items-center justify-center gap-2 hover:bg-[#2d6e44] hover:shadow-lg active:scale-[0.98] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed group mt-6"
            >
              {isLoading ? (
                <>
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Creating account...</span>
                </>
              ) : (
                <>
                  <span>Create Account</span>
                  <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                </>
              )}
            </motion.button>

            {/* Login Link */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.0, duration: 0.6 }}
              className="text-center pt-6"
            >
              <span className="text-gray-600">Already have an account? </span>
              <button
                type="button"
                onClick={() => navigate(`/login?role=${role}`)}
                className="text-[#1a4a2e] font-semibold hover:text-[#2d6e44] transition-colors"
              >
                Sign in →
              </button>
            </motion.div>

            {/* Security Message */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1.1, duration: 0.6 }}
              className="flex items-center justify-center gap-2 pt-6"
            >
              <Shield className="w-4 h-4 text-gray-400" />
              <p className="text-xs text-gray-500">Your information is protected and encrypted</p>
            </motion.div>
          </form>
        </div>
      </motion.div>
    </div>
  );
};
