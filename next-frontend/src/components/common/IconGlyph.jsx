"use client";

import React from 'react';
import {
  ArchiveRestore,
  Award,
  ArrowRight,
  Bookmark,
  BookOpen,
  Bot,
  Calendar,
  Camera,
  CheckCircle,
  Cloud,
  Compass,
  Clock,
  Download,
  Facebook,
  Globe,
  Google,
  GripVertical,
  Heart,
  Image,
  Instagram,
  Mail,
  Map,
  MapPin,
  MessageCircle,
  MessageSquare,
  Microphone,
  Mountain,
  Pinterest,
  Play,
  Route,
  ArrowsLeftRight,
  BarChart,
  Columns,
  Search,
  Share2,
  Shield,
  Star,
  Sun,
  Sparkles
} from '@components/icons';

const ICONS = {
  ArchiveRestore,
  Award,
  ArrowRight,
  Bookmark,
  BookOpen,
  Bot,
  Calendar,
  Camera,
  CheckCircle,
  Cloud,
  Compass,
  Clock,
  Download,
  Facebook,
  Globe,
  Google,
  GripVertical,
  Heart,
  Image,
  Instagram,
  Mail,
  Map,
  MapPin,
  MessageCircle,
  MessageSquare,
  Microphone,
  Mountain,
  Pinterest,
  Play,
  Route,
  ArrowsLeftRight,
  BarChart,
  Columns,
  Search,
  Share2,
  Shield,
  Star,
  Sun,
  Sparkles,
};

export default function IconGlyph({ name, className = '', style }) {
  const Icon = ICONS[name];

  if (!Icon) {
    return null;
  }

  return <Icon className={className} style={style} aria-hidden="true" />;
}
