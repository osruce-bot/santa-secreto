import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'success';
  fullWidth?: boolean;
}

export const Button: React.FC<ButtonProps> = ({ 
  children, 
  variant = 'primary', 
  fullWidth = false, 
  className = '', 
  type = 'button',
  ...props 
}) => {
  const baseStyles = "px-6 py-3 rounded-xl font-bold transition-all duration-200 transform hover:scale-[1.02] active:scale-95 shadow-md flex items-center justify-center gap-2";
  
  const variants = {
    primary: "bg-christmas-red text-white hover:bg-christmas-darkRed border-b-4 border-christmas-darkRed",
    secondary: "bg-christmas-gold text-christmas-green hover:bg-yellow-400 border-b-4 border-yellow-600",
    danger: "bg-white text-christmas-red border border-christmas-red hover:bg-red-50",
    success: "bg-green-600 text-white hover:bg-green-700 border-b-4 border-green-800",
  };

  return (
    <button 
      type={type}
      className={`${baseStyles} ${variants[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};