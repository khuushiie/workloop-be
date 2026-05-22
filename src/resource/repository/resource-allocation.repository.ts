import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ResourceAllocation, ResourceAllocationDocument } from '../schemas/resource-allocation.schema';
import { CreateResourceAllocationDto, UpdateResourceAllocationDto } from '../dto/resource-allocation.dto';
import { CreateProjectDto, UpdateProjectDto } from '../dto/project.dto';
import { Project, ProjectDocument } from '../schemas/project.schema';
import { AllocatedResourceResponse } from '../resource-allocation.service';
import { User } from 'src/users/schemas/user.schema';
import { Deadline } from '../resource.interface';

interface LeanProject {
  _id: Types.ObjectId;
  name: string;
}
interface AllocationQueryFilter {
  endDate?: { $gte: Date };
  startDate?: { $lte: Date };
  projectRole?: string;
}
@Injectable()
export class ResourceRepository {
  constructor(
    @InjectModel(ResourceAllocation.name) private resourceModel: Model<ResourceAllocationDocument>,
    @InjectModel(Project.name) private projectModel: Model<Project>,
    @InjectModel(User.name) private userModel: Model<User>,
  ) {}

  async upsert(
    id: Types.ObjectId,
    updateData: Partial<CreateResourceAllocationDto>,
  ): Promise<ResourceAllocationDocument> {

    const filter = id ? { _id: id } : { _id: new Types.ObjectId() };

    return this.resourceModel
      .findOneAndUpdate(
        filter,
        { $set: updateData },
        {
          new: true,
          upsert: true,
          setDefaultsOnInsert: true,
        },
      )
      .populate('projectId', 'name clientName')
      .populate('userId', 'firstName lastName email')
      .exec();
  }

  async bulkUpsert(
    allocations: UpdateResourceAllocationDto[]
  ): Promise<any> {
    const operations = [];
 
    for (const item of allocations) {
      const { id, ...updateData } = item;
 
      if (id && !Types.ObjectId.isValid(id)) {
        throw new BadRequestException(`Invalid Resource ID`);
      }
 
      const cleanData = {
        ...updateData,
        startDate: new Date(updateData.startDate),
        endDate: new Date(updateData.endDate),
        updatedAt: new Date(),
      };
 
      if (id) {
        operations.push({
          updateOne: {
            filter: { _id: new Types.ObjectId(id) },
            update: { $set: cleanData },
          },
        });
      } else {
        operations.push({
          insertOne: {
            document: {
              ...cleanData,
              createdAt: new Date(),
              userId: new Types.ObjectId(cleanData.userId),
              projectId: new Types.ObjectId(cleanData.projectId),
            },
          },
        });
      }
    }
 
    if (operations.length === 0) return { matchedCount: 0, modifiedCount: 0 };
 
    try {
      return await this.resourceModel.bulkWrite(operations, { ordered: false });
    } catch (error) {
      throw new InternalServerErrorException('Failed to save some resource allocations', error.message);
    }
  }

  async findAll(query: {
    userIds?: string[];
    search?: string;
    role?: string;
    designation?: string;
    startDate?: Date;
    endDate?: Date;
    isAllocated?: boolean;
    page?: number;
    limit?: number;
  }) {
    const { page = 1, limit = 10, search, role, userIds, designation, startDate, endDate, isAllocated } = query;
    const skip = (page - 1) * limit;
    const today = new Date();
    const newStartDate = new Date(startDate);
    const newEndDate = new Date(endDate);
    newEndDate.setUTCHours(23, 59, 59, 999);
    today.setUTCHours(0, 0, 0, 0);

    const userMatch: any = { isSuperAdmin: false, status: 'active' };
    if (userIds?.length) {
      userMatch._id = { $in: userIds.map(id => new Types.ObjectId(id)) };
    }
    if (designation) userMatch.position = designation;

    const pipeline: any[] = [
      { $match: userMatch },

      {
        $lookup: {
          from: 'resourceallocations', 
          let: { uId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$userId', '$$uId'] },
                    ...(startDate && endDate 
                      ? [
                          { $lte: ["$startDate", newEndDate] }, 
                          { $gte: ["$endDate", newStartDate] }
                        ]
                      : [{ $gte: [ "$endDate", today ] }]
                    ),
                    ...(role ? [{ $eq: ['$projectRole', role] }] : []),
                  ]
                }
              }
            },
           
            {
              $lookup: {
                from: 'projects',
                localField: 'projectId',
                foreignField: '_id',
                as: 'projectInfo'
              }
            },
            { $unwind: '$projectInfo' },
            ...(search ? [{
              $match: {
                $or: [
                  { 'projectInfo.name': { $regex: search, $options: 'i' } },
                  { 'projectInfo.clientName': { $regex: search, $options: 'i' } },
                ],
              },
            }] : []),
          ],
          as: 'activeAllocations'
        }
      },

      ...( (search || role) ? [{ $match: { 'activeAllocations.0': { $exists: true } } }] : []),

      ...(typeof isAllocated === 'boolean' 
        ? [{
            $match: {
              'activeAllocations.0': { $exists: isAllocated }
            }
          }] 
        : []
      ),

      {
        $project: {
          _id: 1,
          firstName: 1,
          name: { $concat: ['$firstName', ' ', { $ifNull: ['$lastName', ''] }] },
          designation: { $ifNull: ['$position', 'N/A'] },
          projects: {
            $map: {
              input: '$activeAllocations',
              as: 'alloc',
              in: {
                projectName: '$$alloc.projectInfo.name',
                allocationPercentage: '$$alloc.allocationPercentage'
              }
            }
          },
          totalAllocationPercentage: { $sum: '$activeAllocations.allocationPercentage' },
        }
      },

      
      {
        $addFields: {
          availability: {
            $max: [0, { $subtract: [100, '$totalAllocationPercentage'] }]
          }
        }
      },

      { $sort: { firstName: 1 } },

      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [{ $skip: skip }, { $limit: limit }]
        }
      }
    ];

    const result = await this.userModel.aggregate(pipeline).collation({ locale: 'en', strength: 2 }).exec();

    const finalData = result[0].data;
    const total = result[0].metadata[0]?.total || 0;

    return {
      data: finalData,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findAllocationsByUserId(userId: string): Promise<ResourceAllocationDocument[]> {
    return this.resourceModel
      .find({ userId: new Types.ObjectId(userId) })
      .populate([
        {
          path: 'projectId',
          populate:
            {
              path: 'poc',
              select: 'firstName lastName',
            },
        },
        {
          path: 'assignedBy',
          select: 'firstName lastName',
        },
      ])
      .sort({ endDate: -1 })
      .exec();
  }

  async deleteAllocation(id: string): Promise<ResourceAllocationDocument | null> {
    
    return this.resourceModel
      .findByIdAndDelete(new Types.ObjectId(id))
      .exec();
  }

  async getStats(): Promise<{
    totalProjects: number;
    totalEmployees: number;
    allocatedResources: number;
    avgAllocation: number;
  }> {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const [
      totalProjects,
      totalEmployees,
      allocatedResources,
      totalAllocationResult, // Renamed for clarity
    ] = await Promise.all([
      this.projectModel.countDocuments({ status: 'active' }),
    
      this.userModel
        .countDocuments({
          isSuperAdmin: false,
          status: "active",
        })
        .exec(),
      
      this.resourceModel
        .distinct('userId', {
          endDate: { $gte: today },
        })
        .then((users) => users.length),
      
      this.resourceModel.aggregate([
        { $match: { endDate: { $gte: today } } },
        {
          $group: {
            _id: null,
            totalSum: { $sum: "$allocationPercentage" }
          }
        }
      ]),
    ]);
    
    const totalSumPercentage = totalAllocationResult[0]?.totalSum || 0;
    
    const avgAllocation = totalEmployees > 0 
      ? (totalSumPercentage) / totalEmployees 
      : 0;
    
    return {
      totalProjects,
      totalEmployees,
      allocatedResources,
      avgAllocation,
    };
  }

  async getProjectStats(): Promise<{
    totalProjects: number;
    currentProjects: number;
    completedProjects: number;
    billableProjects: number;
  }> {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
  
    const [
      totalProjects,
      currentProjects,
      completedProjects,
      billableProjects,
    ] = await Promise.all([
      this.projectModel.countDocuments({ status: 'active' }),
    
      this.projectModel.countDocuments({
        status: 'active',
        endDate: { $gte: today },
      }),
    
      this.projectModel.countDocuments({
        $or: [
          { endDate: { $lt: today } }
        ]
      }),
    
      this.projectModel.countDocuments({
        billable: true,
      }),
    ]);
  
    return {
      totalProjects,
      currentProjects,
      completedProjects,
      billableProjects,
    };
  }

  async findAllocationsByUser(userId: Types.ObjectId, excludeId?: string): Promise<ResourceAllocationDocument[]> {
    const query: any = { userId };
    if (excludeId) query._id = { $ne: new Types.ObjectId(excludeId) };
    return this.resourceModel.find(query).exec();
  }


  async getResourceAllocationData(
    start?: Date, 
    end?: Date, 
    userIds?: string[], 
    search?: string, 
    role?: string
  ) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const userMatch: any = { isSuperAdmin: false, status: 'active' };
    if (userIds?.length) {
      userMatch._id = { $in: userIds.map(id => new Types.ObjectId(id)) };
    }

    const allocationMatch: any = {
      $expr: { $eq: ['$userId', '$$uId'] }
    };

    const filters: any[] = [];
    if (start) filters.push({ endDate: { $gte: start } });
    if (end) filters.push({ startDate: { $lte: end } });
    if (role) filters.push({ projectRole: role });

    if (filters.length > 0) {
      allocationMatch.$and = filters;
    }

    return this.userModel.aggregate([
      { $match: userMatch },
      {
        $lookup: {
          from: 'users',
          localField: 'reportingManager',
          foreignField: '_id',
          pipeline: [
            { $project: { firstName: 1, lastName: 1 } }
          ],
          as: 'reportingManagerInfo'
        }
      },
      { $unwind: { path: '$reportingManagerInfo', preserveNullAndEmptyArrays: true } },

      {
        $lookup: {
          from: 'resourceallocations',
          let: { uId: '$_id' },
          pipeline: [
            { $match: allocationMatch },
            {
              $lookup: {
                from: 'projects',
                localField: 'projectId',
                foreignField: '_id',
                as: 'project'
              }
            },
            { $unwind: '$project' },
            ...(search ? [{
              $match: {
                $or: [
                  { 'project.name': { $regex: search, $options: 'i' } },
                  { 'project.clientName': { $regex: search, $options: 'i' } }
                ]
              }
            }] : []),

            {
              $lookup: {
                from: 'users',
                localField: 'project.poc',
                foreignField: '_id',
                pipeline: [
                  { $project: { firstName: 1, lastName: 1 } } 
                ],
                as: 'pocInfo'
              }
            },
            { $unwind: { path: '$pocInfo', preserveNullAndEmptyArrays: true } },

            {
              $addFields: {
                computedStatus: {
                  $switch: {
                    branches: [
                      { 
                        case: { $eq: ['$project.status', 'in-active'] }, 
                        then: 'On-hold' 
                      },
                      { 
                        case: { 
                          $and: [
                            { $eq: ['$project.status', 'active'] },
                            { $gte: ['$project.endDate', today] }
                          ] 
                        }, 
                        then: 'Active' 
                      },
                      { 
                        case: { 
                          $and: [
                            { $eq: ['$project.status', 'active'] },
                            { $lt: ['$project.endDate', today] }
                          ] 
                        }, 
                        then: 'Completed' 
                      }
                    ],
                    default: 'N/A'
                  }
                }
              }
            }
          ],
          as: 'allocations'
        }
      },
      ...( (search || role || start || end) 
           ? [{ $match: { 'allocations.0': { $exists: true } } }] 
           : [] 
      ),
      {
        $project: {
          firstName: 1,
          lastName: 1,
          reportingManagerInfo: 1,
          allocations: 1
        }
      }
    ]).exec();
  }

  async getProjectAllocationData(
    query: {
      search?: string;
      domain?: string;
      category?: string;
      startDate?: Date;
      endDate?: Date;
      status?: string;
      role?: string;
    }
  ) {
    const { search, domain, category, startDate, endDate, status, role } = query;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
  
    const projectMatch: any = { status: { $ne: 'deleted' } };

    if (search) {
      projectMatch.$or = [
        { name: { $regex: search, $options: 'i' } },
        { clientName: { $regex: search, $options: 'i' } }
      ];
    }
    if (domain) projectMatch.domain = domain;
    if (category) projectMatch.category = category;
    if (status) projectMatch.status = status;

    const allocationFilters: AllocationQueryFilter[] = [];
    if (startDate) allocationFilters.push({ endDate: { $gte: startDate } });
    if (endDate) allocationFilters.push({ startDate: { $lte: endDate } });
    if (role) allocationFilters.push({ projectRole: role });

    return this.projectModel.aggregate([
      { $match: projectMatch },

      {
        $lookup: {
          from: 'users',
          localField: 'poc',
          foreignField: '_id',
          pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
          as: 'pocInfo'
        }
      },
      { $unwind: { path: '$pocInfo', preserveNullAndEmptyArrays: true } },

      {
        $lookup: {
          from: 'resourceallocations',
          let: { pId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$projectId', '$$pId'] },
                ...(allocationFilters.length > 0 ? { $and: allocationFilters } : {})
              }
            },
            {
              $lookup: {
                from: 'users',
                localField: 'userId',
                foreignField: '_id',
                pipeline: [{ $project: { firstName: 1, lastName: 1, position: 1 } }],
                as: 'userInfo'
              }
            },
            { $unwind: '$userInfo' }
          ],
          as: 'resourceAllocations'
        }
      },

      ...( (role || startDate || endDate) ? [{ $match: { 'resourceAllocations.0': { $exists: true } } }] : [] ),

      {
        $project: {
          name: 1,
          clientName: 1,
          category: 1,
          domain: 1,
          startDate: 1,
          endDate: 1,
          status: 1,
          billable: 1,
          pocInfo: 1,
          resourceAllocations: 1
        }
      }
    ]).exec();
  }

  async findById(id: string): Promise<ResourceAllocationDocument> {
    return this.resourceModel.findById(id).exec();
  }

  async findAllocationsInRange(userId: string, start: Date, end: Date): Promise<ResourceAllocationDocument[]> {
    return this.resourceModel.find({
      userId: new Types.ObjectId(userId),
      startDate: { $lte: end },
      endDate: { $gte: start },
    }).exec();
  }

  async createProject(createProjectDto: CreateProjectDto): Promise<ProjectDocument> {
    const newProject = new this.projectModel(createProjectDto);
    return newProject.save();
  }

  async findAllProject(
    filter: any,
    skip: number,
    limit: number,
  ): Promise<{ results: ProjectDocument[]; total: number }> {

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const result = await this.projectModel.aggregate([
      { $match: filter },
      {
        $facet: {
          totalCount: [{ $count: 'count' }],
          data: [
            { $sort: { createdAt: -1 } },
            { $skip: skip },
            { $limit: limit },

            {
              $lookup: {
                from: 'users',
                localField: 'poc',
                foreignField: '_id',
                as: 'pocData',
              },
            },
            { $unwind: { path: '$pocData', preserveNullAndEmptyArrays: true } },
          
            {
              $lookup: {
                from: 'users',
                localField: 'createdBy',
                foreignField: '_id',
                as: 'creatorData',
              },
            },
            { $unwind: { path: '$creatorData', preserveNullAndEmptyArrays: true } },

            {
              $lookup: {
                from: 'resourceallocations',
                let: { projectId: '$_id' }, 
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          { $eq: ['$projectId', '$$projectId'] }, 
                          { $gte: ['$endDate', today] }          
                        ]
                      }
                    }
                  }
                ],
                as: 'rawResources',
              },
            },
          
            {
              $lookup: {
                from: 'users',
                localField: 'rawResources.userId',
                foreignField: '_id',
                as: 'userData',
              },
            },
          
            {
              $project: {
                name: 1,
                description: 1,
                clientName: 1,
                capacity: 1,
                startDate: 1,
                endDate: 1,
                domain: 1,
                status: 1,
                priority: 1,
                billable: 1,
                category: 1,
                createdAt: 1,
                updatedAt: 1,
                poc: {
                  firstName: '$pocData.firstName',
                  lastName: '$pocData.lastName',
                },

                createdBy: {
                  firstName: '$creatorData.firstName',
                  lastName: '$creatorData.lastName',
                },

                allocatedResources: {
                  $map: {
                    input: '$rawResources',
                    as: 'res',
                    in: {
                      allocationPercentage: '$$res.allocationPercentage',
                      userId: {
                        $let: {
                          vars: {
                            matchedUser: {
                              $arrayElemAt: [
                                {
                                  $filter: {
                                    input: '$userData',
                                    as: 'u',
                                    cond: { $eq: ['$$u._id', '$$res.userId'] },
                                  },
                                },
                                0,
                              ],
                            },
                          },
                          in: {
                            firstName: '$$matchedUser.firstName',
                            lastName: '$$matchedUser.lastName',
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          ],
        },
      },
    ]);

    const results = result[0]?.data || [];
    const total = result[0]?.totalCount[0]?.count || 0;
    return { results, total };
  }

  async findByProjectId(id: string): Promise<ProjectDocument | null> {
    return this.projectModel
      .findById(id)
      .populate('poc', 'firstName lastName')
      .populate('createdBy', 'firstName lastName')
      .exec();
  }

  async updateProject(id: string, data: UpdateProjectDto,) {
    return this.projectModel
      .findByIdAndUpdate(id, { $set: data }, { new: true })
      .exec();
  }

  async deleteProject(id: string): Promise<ProjectDocument | null> {
  const deletedProject = await this.projectModel.findByIdAndDelete(id).exec();
  
  if (deletedProject) {
    await this.resourceModel.deleteMany({ projectId: new Types.ObjectId(id) }).exec();
  }
  
  return deletedProject;
}

  async isNameDuplicate(name: string, excludeId?: string): Promise<boolean> {
    const query: any = { 
      name: { $regex: new RegExp(`^${name}$`, 'i') } 
    };  

    if (excludeId) {
      query._id = { $ne: excludeId };
    } 

    const count = await this.projectModel.countDocuments(query).exec();
    return count > 0;
  }


  async getProjectDropdown(): Promise<{ label: string; value: Types.ObjectId }[]> {
    const today = new Date();
    today.setHours(0, 0, 0, 0); 

    const projects = await this.projectModel
      .find({ status: 'active', endDate: { $gte: today } })
      .select('name _id')
      .lean<LeanProject[]>()
      .exec();

    return projects.map(project => ({
      label: project.name,
      value: project._id,
    }));
  }

  async hasAllocations(projectId: string): Promise<boolean> {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const count = await this.resourceModel
      .countDocuments({ 
        projectId: new Types.ObjectId(projectId),
        endDate: { $gte: today },
      })
      .exec();
      
    return count > 0;
  }

  async getUserCurrentTotalAllocation(userId: Types.ObjectId, excludeResourceId?: Types.ObjectId): Promise<number> {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const filter: any = { 
      userId,
      endDate: { $gte: today }
    };

    if (excludeResourceId) {
      filter._id = { $ne: new Types.ObjectId(excludeResourceId) };
    }

    const result = await this.resourceModel.aggregate([
      {
           $match: {
         ...filter,
         endDate: { $gte: today },
    },
      },
      { $group: { _id: null, total: { $sum: "$allocationPercentage" } } }
    ]);

    return result.length > 0 ? result[0].total : 0;
  }

  async getProjectDates(projectId: Types.ObjectId) {
    return this.projectModel.findById(projectId).select('startDate endDate').lean().exec();
  }

  async findAllocatedResources(projectId: string) {
    return this.resourceModel
      .find({ projectId: new Types.ObjectId(projectId) })
      .populate({
        path: 'userId',
        select: 'firstName lastName', 
      })
      .lean()
      .exec();
  }

  async isValidEmployee(userId: Types.ObjectId | string): Promise<boolean> {
    const user = await this.userModel
      .findOne({ 
        _id: userId, 
        status: 'active', 
        isSuperAdmin: false 
      })
      .select('_id')
      .lean()
      .exec();

    return !!user;
  }

  async getBasicStats() {  
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const result = await this.projectModel.aggregate([
      {
        $facet: {
          domainStats: [
            {
              $group: {
                _id: '$domain',
                count: { $sum: 1 }
              }
            }
          ],
        
          billingStats: [
            { $group: { _id: '$billable', count: { $sum: 1 } } }
          ]
        }
      }
    ]);
  
    return result[0] || { domainStats: [], billingStats: [] };
  }

  async getClassificationByMonth(year: number) {
    const startOfYear = new Date(`${year}-01-01T00:00:00.000Z`);
    const endOfYear = new Date(`${year}-12-31T23:59:59.999Z`);

    return this.projectModel.aggregate([
      {
        $match: {
          startDate: { $lte: endOfYear },
          endDate: { $gte: startOfYear }
        }
      },
      {
        $addFields: {
          allMonths: { $range: [1, 13] }
        }
      },
      { $unwind: '$allMonths' },
      {
        $addFields: {
          monthStart: { $dateFromParts: { year: year, month: '$allMonths', day: 1 } },
          monthEnd: { $dateFromParts: { year: year, month: '$allMonths', day: 31 } }
        }
      },
      {
        $match: {
          $expr: {
            $and: [
              { $lte: ['$startDate', '$monthEnd'] },
              { $gte: ['$endDate', '$monthStart'] }
            ]
          }
        }
      },
      {
        $group: {
          _id: {
            month: '$allMonths',
            priority: '$priority'
          },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id.month': 1 } }
    ]);
  }

  async getUpcomingDeadlines(year: number) {
    return this.projectModel
      .find({
        endDate: { $gte: new Date(`${year}-01-01`), $lte: new Date(`${year}-12-31`) },
        status: { $eq: 'active' },
      })
      .select('name startDate endDate')
      .sort({ endDate: 1 })
      .lean<Deadline[]>();
  }

  async getTeamSizesAndRoles() {
    const today = new Date();  

    return this.projectModel.aggregate([
      {
        $match: { endDate: { $gte: today } }
      },
      {
        $lookup: {
          from: 'resourceallocations',
          localField: '_id',
          foreignField: 'projectId',
          as: 'allAllocations',
        },
      },
      {
        $addFields: {
          allocations: {
            $filter: {
              input: '$allAllocations',
              as: 'alloc',
              cond: { 
                $or: [
                  { $gt: ['$$alloc.endDate', today] },
                  { $eq: ['$$alloc.endDate', null] }
                ]
              }
            }
          }
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: 'allocations.userId',
          foreignField: '_id',
          as: 'userDetails',
        },
      },
      {
        $project: {
          name: 1,
          capacity: 1,
          currentTotalAllocation: { $size: '$allocations' },

          teamDetails: {
            $map: {
              input: '$allocations',
              as: 'alloc',
              in: {
                role: '$$alloc.projectRole',
                percentage: '$$alloc.allocationPercentage',
                userId: '$$alloc.userId',
                fullName: {
                  $let: {
                    vars: {
                      user: {
                        $arrayElemAt: [
                          {
                            $filter: {
                              input: '$userDetails',
                              as: 'u',
                              cond: { $eq: ['$$u._id', '$$alloc.userId'] }
                            }
                          },
                          0
                        ]
                      }
                    },
                    in: { 
                      $trim: { 
                        input: { 
                          $concat: [
                            { $ifNull: ['$$user.firstName', 'Unknown'] }, 
                            ' ', 
                            { $ifNull: ['$$user.lastName', ''] }
                          ] 
                        } 
                      } 
                    }
                  }
                }
              }
            }
          }
        },
      },
    ]);
  }

  async findOverlappingProjectAllocation(
    userId: Types.ObjectId,
    projectId: Types.ObjectId,
    excludeId?: Types.ObjectId
  ) {

    const today = new Date();
    today.setHours(0, 0, 0, 0); 

    const query: any = {
      userId,
      projectId,
      $and: [
        { endDate: { $gte: today } }
      ]
    };

    if (excludeId) {
      query._id = { $ne: new Types.ObjectId(excludeId) };
    }

    return this.resourceModel.findOne(query).lean();
  }

}