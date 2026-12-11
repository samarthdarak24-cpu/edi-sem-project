import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  ArrowRight, 
  Eye, 
  EyeOff, 
  Mail, 
  Lock, 
  User,
  Phone,
  MapPin,
  Building,
  FileText,
  Leaf,
  Globe,
  Shield
} from 'lucide-react';

type UserRole = 'farmer' | 'fpo' | 'buyer';

interface FormField {
  name: string;
  label: string;
  type: string;
  icon: React.ReactNode;
  placeholder: string;
  required?: boolean;
}

const formFields: Record<UserRole, FormField[]> = {
  farmer: [
    { name: 'fullName', label: 'Full Name', type: 'text', icon: <User />, placeholder: 'Enter your full name', required: true },
    { name: 'mobile', label: 'Mobile Number', type: 'tel', icon: <Phone />, placeholder: 'Enter mobile number', required: true },
    { name: 'email', label: 'Email', type: 'email', icon: <Mail />, placeholder: 'Enter your email', required: true },
    { name: 'village', label: 'Village / City', type: 'text', icon: <MapPin />, placeholder: 'Enter your village or city', required: true },
    { name: 'state', label: 'State', type: 'text', icon: <MapPin />, placeholder: 'Select your state', required: true },
    { name: 'mainCrop', label: 'Main Crop', type: 'text', icon: <Leaf />, placeholder: 'Enter your main crop', required: true },
    { name: 'password', label: 'Password', type: 'password', icon: <Lock />, placeholder: 'Create a password', required: true },
    { name: 'confirmPassword', label: 'Confirm Password', type: 'password', icon: <Lock />, placeholder: 'Confirm your password', required: true },
  ],
  fpo: [
    { name: 'fpoName', label: 'FPO Name', type: 'text', icon: <Building />, placeholder: 'Enter FPO name', required: true },
    { name: 'contactPerson', label: 'Contact Person', type: 'text', icon: <User />, placeholder: 'Enter contact person name', required: true },
    { name: 'mobile', label: 'Mobile Number', type: 'tel', icon: <Phone />, placeholder: 'Enter mobile number', required: true },
    { name: 'email', label: 'Email', type: 'email', icon: <Mail />, placeholder: 'Enter email address', required: true },
    { name: 'registrationNumber', label: 'Registration Number', type: 'text', icon: <FileText />, placeholder: 'Enter registration number', required: true },
    { name: 'location', label: 'Location', type: 'text', icon: <MapPin />, placeholder: 'Enter FPO location', required: true },
    { name: 'state', label: 'State', type: 'text', icon: <MapPin />, placeholder: 'Select state', required: true },
    { name: 'password', label: 'Password', type: 'password', icon: <Lock />, placeholder: 'Create a password', required: true },
    { name: 'confirmPassword', label: 'Confirm Password', type: 'password', icon: <Lock />, placeholder: 'Confirm your password', required: true },
  ],
  buyer: [
    { name: 'businessName', label: 'Business / Organization Name', type: 'text', icon: <Building />, placeholder: 'Enter business name', required: true },
    { name: 'contactPerson', label: 'Contact Person', type: 'text', icon: <User />, placeholder: 'Enter contact person name', required: true },
    { name: 'mobile', label: 'Mobile Number', type: 'tel', icon: <Phone />, placeholder: 'Enter mobile number', required: true },
    { name: 'email', label: 'Email', type: 'email', icon: <Mail />, placeholder: 'Enter email address', required: true },
    { name: 'businessType', label: 'Business Type', type: 'text', icon: <Building />, placeholder: 'Select business type', required: true },
    { name: 'location', label: 'Location', type: 'text', icon: <MapPin />, placeholder: 'Enter business location', required: true },
    { name: 'state', label: 'State', type: 'text', icon: <MapPin />, placeholder: 'Select state', required: true },
    { name: 'password', label: 'Password', type: 'password', icon: <Lock />, placeholder: 'Create a password', required: true },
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

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialRole = (searchParams.get('role') as UserRole) || 'farmer';
  
  const [role, setRole] = useState<UserRole>(initialRole);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [language, setLanguage] = useState('English');
  const [showLanguageDropdown, setShowLanguageDropdown] = useState(false);
  const [agreeToTerms, setAgreeToTerms] = useState(false);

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

    setIsLoading(true);
    
    // Simulate API call
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    setIsLoading(false);
    navigate(`/${role}/dashboard`);
  };

  const handleInputChange = (name: string, value: string) => {
    setFormData({ ...formData, [name]: value });
  };

  return (
    <div className="min-h-screen bg-[#F7F5ED] flex items-center justify-center p-5 sm:p-6">
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6 }}
        className="w-full max-w-[900px] bg-white/70 backdrop-blur-xl rounded-[32px] shadow-[0_20px_80px_rgba(0,0,0,0.08)] overflow-hidden"
      >
        <div className="p-8 sm:p-12">
          {/* Language Selector */}
          <div className="flex justify-end mb-8">
            <div className="relative">
              <button
                onClick={() => setShowLanguageDropdown(!showLanguageDropdown)}
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/60 border border-[rgba(30,50,30,0.12)] text-sm text-[#1C251D] hover:bg-white/80 transition-all"
              >
                <Globe className="w-4 h-4" />
                <span>{language}</span>
                <span className="text-xs">▾</span>
              </button>
              
              {showLanguageDropdown && (
                <div className="absolute right-0 mt-2 w-40 bg-white rounded-xl shadow-lg border border-[rgba(30,50,30,0.12)] overflow-hidden z-50">
                  {['English', 'Hindi', 'Marathi'].map((lang) => (
                    <button
                      key={lang}
                      onClick={() => {
                        setLanguage(lang);
                        setShowLanguageDropdown(false);
                      }}
                      className="w-full text-left px-4 py-2.5 text-sm hover:bg-[#F7F5ED] transition-colors"
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Logo & Branding */}
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="mb-8"
          >
            <div className="flex items-center gap-3 mb-2">
              <div className="w-12 h-12 rounded-2xl bg-[#234D2C] flex items-center justify-center">
                <Leaf className="w-6 h-6 text-[#D7F45B]" strokeWidth={2} />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-[#234D2C]">KisanNexus</h2>
                <p className="text-xs text-[#6F756D]">Connecting Farms to Better Markets</p>
              </div>
            </div>
          </motion.div>

          {/* Role Selector */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="mb-8"
          >
            <div className="flex gap-2 p-1.5 bg-[rgba(247,245,237,0.8)] rounded-full border border-[rgba(30,50,30,0.08)]">
              {(['farmer', 'fpo', 'buyer'] as UserRole[]).map((r) => (
                <button
                  key={r}
                  onClick={() => setRole(r)}
                  className={`flex-1 py-2.5 px-4 rounded-full text-sm font-medium transition-all duration-300 ${
                    role === r
                      ? 'bg-[#D7F45B] text-[#234D2C] shadow-sm'
                      : 'text-[#6F756D] hover:text-[#234D2C]'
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
            <h3 className="text-3xl font-bold text-[#1C251D] mb-2">{headlines.title}</h3>
            <p className="text-[#6F756D]">{headlines.description}</p>
          </motion.div>

          {/* Registration Form */}
          <form onSubmit={handleRegister} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {currentFields.map((field) => (
                <div
                  key={field.name}
                  className={field.name.includes('password') ? 'md:col-span-2' : ''}
                >
                  <div className="relative">
                    <div className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#6F756D]">
                      {field.icon}
                    </div>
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
                      className="w-full h-14 pl-12 pr-12 rounded-[14px] border border-[rgba(30,50,30,0.15)] bg-white/45 text-[#1C251D] placeholder:text-[#6F756D] focus:border-[#234D2C] focus:ring-2 focus:ring-[#234D2C]/20 focus:bg-white/70 transition-all outline-none"
                      required={field.required}
                    />
                    {field.type === 'password' && (
                      <button
                        type="button"
                        onClick={() =>
                          field.name === 'password'
                            ? setShowPassword(!showPassword)
                            : setShowConfirmPassword(!showConfirmPassword)
                        }
                        className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6F756D] hover:text-[#234D2C] transition-colors"
                      >
                        {(field.name === 'password' ? showPassword : showConfirmPassword) ? (
                          <EyeOff className="w-5 h-5" />
                        ) : (
                          <Eye className="w-5 h-5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Terms & Privacy */}
            <div className="pt-4">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreeToTerms}
                  onChange={(e) => setAgreeToTerms(e.target.checked)}
                  className="w-5 h-5 mt-0.5 rounded border-[rgba(30,50,30,0.15)] text-[#234D2C] focus:ring-[#234D2C]"
                />
                <span className="text-sm text-[#6F756D] leading-relaxed">
                  I agree to the{' '}
                  <button type="button" className="text-[#234D2C] font-medium hover:underline">
                    Terms and Conditions
                  </button>{' '}
                  and{' '}
                  <button type="button" className="text-[#234D2C] font-medium hover:underline">
                    Privacy Policy
                  </button>
                </span>
              </label>
            </div>

            {/* Register Button */}
            <button
              type="submit"
              disabled={isLoading || !agreeToTerms}
              className="w-full h-14 bg-[#234D2C] text-white rounded-[14px] font-semibold flex items-center justify-center gap-2 hover:bg-[#4F7F3A] hover:-translate-y-0.5 hover:shadow-lg transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed group mt-6"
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
            </button>

            {/* Login Link */}
            <div className="text-center pt-4">
              <span className="text-[#6F756D]">Already have an account? </span>
              <button
                type="button"
                onClick={() => navigate(`/login?role=${role}`)}
                className="text-[#234D2C] font-semibold hover:text-[#4F7F3A] transition-colors"
              >
                Sign in →
              </button>
            </div>

            {/* Security Message */}
            <div className="flex items-center justify-center gap-2 pt-6">
              <Shield className="w-4 h-4 text-[#6F756D]" />
              <p className="text-xs text-[#6F756D]">Your information is protected.</p>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
};
