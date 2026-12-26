"use client";

import React from 'react';
import DotSpinner from './DotSpinner';

const Button = ({
  children,
  variant = 'secondary',
  size = 'md',
  disabled = false,
  loading = false,
  icon: Icon,
  iconPosition = 'left',
  iconWeight,
  iconColor = 'inherit',
  className = '',
  style = {},
  onClick,
  type = 'button',
  href,
  target,
  rel,
  ...props
}) => {
  // Base styles that all buttons share
  const baseStyles = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 'var(--public-control-height, 44px)',
    gap: '0.5rem',
    fontFamily: 'inherit',
    fontWeight: 500,
    letterSpacing: '-0.01em',
    textDecoration: 'none',
    border: 'none',
    borderRadius: '9999px',
    cursor: disabled || loading ? 'not-allowed' : 'pointer',
    transition: 'all 0.2s ease-in-out',
    boxShadow: 'none',
    opacity: disabled || loading ? 0.6 : 1,
    // Prevent text selection and focus outline issues
    userSelect: 'none',
    WebkitUserSelect: 'none',
    MozUserSelect: 'none',
    msUserSelect: 'none',
    WebkitTapHighlightColor: 'transparent',
    WebkitTouchCallout: 'none',
    ...style
  };

  // Size variants
  const sizeStyles = {
    xs: {
      padding: '0.375rem 0.75rem',
      fontSize: '0.75rem',
      gap: '0.25rem'
    },
    sm: {
      padding: '0.5rem 1.125rem',
      fontSize: '0.9375rem',
      gap: '0.375rem'
    },
    md: {
      padding: '0.625rem 1.375rem',
      fontSize: '0.9375rem',
      gap: '0.5rem'
    },
    lg: {
      padding: '0.875rem 1.625rem',
      fontSize: '1rem',
      gap: '0.5rem'
    },
    xl: {
      padding: '1rem 2rem',
      fontSize: '1.125rem',
      gap: '0.75rem'
    }
  };

  // Flat pills: green for the one main action, tan for everything else
  const variantStyles = {
    primary: {
      backgroundColor: 'var(--button-filled-bg)',
      color: 'var(--text-primary)',
      hoverBackgroundColor: 'var(--button-filled-hover)',
    },
    secondary: {
      backgroundColor: 'var(--button-filled-bg)',
      color: 'var(--text-primary)',
      hoverBackgroundColor: 'var(--button-filled-hover)',
    },
    outline: {
      backgroundColor: 'transparent',
      color: 'var(--link)',
      borderColor: 'var(--border-hover)',
      hoverBackgroundColor: 'var(--surface)',
    },
    ghost: {
      backgroundColor: 'transparent',
      color: 'var(--text-primary)',
      hoverBackgroundColor: 'var(--surface-hover)',
    },
    danger: {
      backgroundColor: 'var(--error-red)',
      color: '#ffffff',
      hoverBackgroundColor: '#b91c1c',
    },
    success: {
      backgroundColor: 'var(--accent-green)',
      color: '#ffffff',
      hoverBackgroundColor: 'var(--accent-green-dark)',
    }
  };

  const currentVariant = variantStyles[variant] || variantStyles.secondary;
  const currentSize = sizeStyles[size] || sizeStyles.md;

  const buttonStyles = {
    ...baseStyles,
    ...currentSize,
    backgroundColor: currentVariant.backgroundColor,
    color: currentVariant.color,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: currentVariant.borderColor || 'transparent',
    // Ensure text is always visible and inherited by children
    textShadow: 'none'
  };

  const handleMouseEnter = (e) => {
    if (disabled || loading) return;
    e.currentTarget.style.backgroundColor = currentVariant.hoverBackgroundColor;
  };

  const handleMouseLeave = (e) => {
    if (disabled || loading) return;
    e.currentTarget.style.backgroundColor = currentVariant.backgroundColor;
  };

  const iconSizePx =
    size === 'xs'
      ? 14
      : size === 'sm'
        ? 18
        : size === 'lg'
          ? 20
          : size === 'xl'
            ? 22
            : 18;

  const iconElement = Icon && (
    <Icon 
      size={iconSizePx}
      weight={iconWeight}
      className="flex-shrink-0"
      style={{
        color: iconColor,
        flexShrink: 0
      }}
    />
  );

  const content = (
    <>
      {loading && <DotSpinner size={16} label="Loading" />}
      {!loading && Icon && iconPosition === 'left' && iconElement}
      <span 
        className="button-text-no-select"
        unselectable="on"
        style={{ 
          color: 'inherit',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          MozUserSelect: 'none',
          msUserSelect: 'none',
          WebkitTouchCallout: 'none',
          WebkitTapHighlightColor: 'transparent',
          pointerEvents: 'none'
        }}
      >{children}</span>
      {!loading && Icon && iconPosition === 'right' && iconElement}
    </>
  );

  // If href is provided, render as anchor tag
  if (href) {
    return (
      <a
        href={href}
        target={target}
        rel={rel}
        className={`ui-button ${className}`.trim()}
        style={buttonStyles}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={disabled || loading ? (e) => e.preventDefault() : onClick}
        data-button-component="true"
        unselectable="on"
        draggable="false"
        {...props}
      >
        {content}
      </a>
    );
  }

  // Otherwise render as button
  return (
    <button
      type={type}
      className={`ui-button ${className}`.trim()}
      style={buttonStyles}
      disabled={disabled || loading}
      onClick={onClick}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      data-button-component="true"
      unselectable="on"
      draggable="false"
      {...props}
    >
      {content}
    </button>
  );
};

export default Button;
