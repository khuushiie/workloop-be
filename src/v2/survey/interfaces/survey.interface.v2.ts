import { Types } from 'mongoose';

export interface SurveyQuestionResponse {
  _id: Types.ObjectId;
  questionText: string;
  type: 'text' | 'number' | 'mcq' | 'rating' | 'date' | 'boolean';
  options: {
    label: string;
    value: string;
  }[];
  isRequired: boolean;
  orderIndex: number;
  maxRating: number;
}

export interface ISurveyProgress {
  userId: Types.ObjectId;
  surveyId: Types.ObjectId;

  status: Types.ObjectId | undefined;
  answers: Array<{
    questionId: Types.ObjectId;
    value?: string | string[];
    numericValue?: number;
    BooleanValue?: boolean;
    dateValue?: Date;
    selectedOptionLabel?: string;
  }>;
  startTime: Date;
  updatedAt: Date;
  submittedAt?: Date;
  endTime?: Date;

  lastDbUpdate?: Date;
}

export interface Survey {
  _id: Types.ObjectId;
  title: string;
  description?: string;
  questions: SurveyQuestionResponse[];
  startTime: Date;
  endTime: Date;
  status: string;
  createdBy: string;
}

export interface ISurveyReportFilters {
  status?: 'completed' | 'in-progress' | 'pending';
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
  search?: string;
}

export interface IMongoDateFilter {
  $gte?: Date;
  $lte?: Date;
}

export interface ISurvey {
  _id: Types.ObjectId;
  title: string;
  description?: string;
  questions: SurveyQuestionResponse[];
  startTime: Date;
  endTime: Date;
  status: 'draft' | 'published' | 'template' | 'inactive';
  assignee: {
    type: 'individual' | 'department' | 'role' | 'designation';
    value: Types.ObjectId[];
  };
  organizationId: Types.ObjectId;
}

export interface ISurveyLean extends ISurvey {
  _id: Types.ObjectId;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
  __v: number;
}

export interface ISurveyAnswer {
  questionId: Types.ObjectId;
  value?: string | string[];
  numericValue?: number;
  BooleanValue?: boolean;
  dateValue?: Date;
  selectedOptionLabel?: string;
}
