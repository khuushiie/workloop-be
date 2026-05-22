import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { Project } from './schemas/project.schema';
import { CreateProjectDto, UpdateProjectDto } from './dto/project.dto';
import { ResourceAllocation, ResourceAllocationDocument } from './schemas/resource-allocation.schema';
import { CreateResourceAllocationDto } from './dto/resource-allocation.dto';
import { BadRequestException } from 'src/common/exceptions/api.exception';
import { ResourceRepository } from './repository/resource-allocation.repository';
import * as ExcelJS from 'exceljs'
import { FiltersService } from 'src/filters/filters.service';
import { BasicStats, BillingStat, Classification, Deadline, FilterItem, FilterResponse, ProjectTeamData, RoleHeatmap, StatusCount } from './resource.interface';

export interface AllocatedResourceResponse {
  projectId: string;
  allocationPercentage: number;
  userId: {
    firstName: string;
    lastName: string;
  };
}
@Injectable()
export class ResourceAllocationService {
  constructor(
    @InjectModel(ResourceAllocation.name) private resourceAllocationModel: Model<ResourceAllocation>,
    private readonly resourceRepository: ResourceRepository,
    private readonly filtersService: FiltersService,
  ) {}
  

  async upsertAllocation(dto: CreateResourceAllocationDto) {
    const { userId, projectId, allocationPercentage, startDate, endDate, id } = dto;
    const start = new Date(startDate);
    const end = new Date(endDate);
    const userOid = new Types.ObjectId(userId);
    const projectOid = new Types.ObjectId(projectId);

    const existingOverlap = await this.resourceRepository.findOverlappingProjectAllocation(
      userOid,
      projectOid,
      id
    );

    if (existingOverlap) {
      throw new BadRequestException(
        `This user is already allocated to this project.`
      );
    }

    if (start >= end) {
      throw new BadRequestException('End date must be after start date');
    }

    const project = await this.resourceRepository.getProjectDates(new Types.ObjectId(projectId));
    if (!project) {
      throw new NotFoundException('Project not found');
    }

    const projStart = new Date(project.startDate);
    const projEnd = new Date(project.endDate);

    if (start < projStart || end > projEnd) {
      throw new BadRequestException(
        `please select valid start and end date for allocation`
      );
    }

    const currentTotal = await this.resourceRepository.getUserCurrentTotalAllocation(
      new Types.ObjectId(userId), 
      id
    );

    const today = new Date();

    let warningMessage = null;
    if (currentTotal + allocationPercentage > 100 && end >= today) {
      warningMessage = `User capacity reached ${currentTotal + allocationPercentage}%. 100% limit exceeded.`;
    }

    const result = await this.resourceRepository.upsert(id, dto);

    return {
      success: true,
      data: result,
      message: warningMessage || 'Allocation saved successfully'
    };
  }

  async deleteAllocation(id: string): Promise<ResourceAllocationDocument> {
    const deletedAllocation = await this.resourceRepository.deleteAllocation(id);

    if (!deletedAllocation) {
      throw new NotFoundException(`Resource allocation with ID ${id} not found`);
    }

    return deletedAllocation;
  }

  async findOne(id: string): Promise<ResourceAllocation> {
    const resourceAllocation = await this.resourceAllocationModel
      .findById(id)
      .populate('projectId', 'name description domain clientName status')  
      .populate('userId', 'firstName lastName')
      .exec();

    if (!resourceAllocation) throw new NotFoundException(`Resource Allocation with ID ${id} not found`);
    return resourceAllocation;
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
    return this.resourceRepository.findAll(query);
  }

  async findResourceDetailsById(userId: string) {
    const allAllocations = await this.resourceRepository.findAllocationsByUserId(userId);
    
    const today = new Date();
    today.setHours(0, 0, 0, 0); 

    const currentProjects = [];
    const previousProjects = [];  

    for (const allocation of allAllocations) {
      const endDate = new Date(allocation.endDate);

      if (endDate >= today) {
        currentProjects.push(allocation);
      } else {
        previousProjects.push(allocation);
      }
    } 

    return {
      userId,
      summary: {
        totalAllocations: allAllocations.length,
        activeCount: currentProjects.length,
        previousCount: previousProjects.length,
      },
      currentProjects,
      previousProjects,
    };
  }

  async getUtilization(userId: string) {
    const allocations = await this.resourceAllocationModel.find({ 
      userId: new Types.ObjectId(userId) 
    });

    const totalInvolvement = allocations.reduce((sum, res) => sum + res.allocationPercentage, 0);

    return {
      userId,
      totalInvolvement, 
      availableCapacity: 100 - totalInvolvement,
      allocations: allocations.map(a => ({
        projectId: a.projectId,
        allocationPercentage: a.allocationPercentage,
        role: a.projectRole
      }))
    };
  }

  async bulkUpsertAllocations(dtos: CreateResourceAllocationDto[]) {
    
    for (const dto of dtos) {
      const start = new Date(dto.startDate);
      const end = new Date(dto.endDate);

      if (start >= end) {
        throw new BadRequestException(`End date must be after start date for user ${dto.userId}`);
      }
    }

    const result = await this.resourceRepository.bulkUpsert(dtos);

    return {
      message: 'Bulk upsert successful',
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      upsertedCount: result.upsertedCount,
    };
  }

  async getStats() {
      try {
      const stats = await this.resourceRepository.getStats();
      return stats;
    } catch (error) {
      throw new BadRequestException('Could not fetch resources statistics');
    }
  }

  async getProjectStats() {
      try {
      const stats = await this.resourceRepository.getProjectStats();
      return stats;
    } catch (error) {
      throw new BadRequestException('Could not fetch projects statistics');
    }
  }

  async generateResourceExcel(
    startDate?: string, 
    endDate?: string, 
    userIds?: string[], 
    search?: string, 
    role?: string
  ): Promise<Buffer> {
    try {
      const start = startDate ? new Date(startDate) : undefined;
      const end = endDate ? new Date(endDate) : undefined;

      
      const data = await this.resourceRepository.getResourceAllocationData(
          start, 
          end, 
          userIds, 
          search, 
          role
      );

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Resource Allocations');

      const titleRow = worksheet.addRow(['RESOURCE ALLOCATION REPORT']);
      worksheet.mergeCells('A1:L1'); 
      titleRow.font = { bold: true, size: 16 };
      titleRow.alignment = { horizontal: 'center', vertical: 'middle' };
      titleRow.height = 30;

      const filterParts = [];
      if (startDate || endDate) filterParts.push(`Date: ${startDate || 'N/A'} to ${endDate || 'N/A'}`);
      if (role) filterParts.push(`Role: ${role}`);
      if (search) filterParts.push(`Search: "${search}"`);
      if (userIds && userIds.length > 0) filterParts.push(`Filtered for ${userIds.length} specific users`);

      const activeFilters = filterParts.length > 0 ? filterParts.join(' | ') : 'None';
      const generatedAt = `Generated on: ${new Date().toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata'
      })}`;

      const filterRow = worksheet.addRow([`Active Filters: ${activeFilters}`]);
      worksheet.mergeCells('A2:L2');
      filterRow.font = { italic: true, color: { argb: 'FF444444' } };
      filterRow.alignment = { horizontal: 'left' }; 

      const metaRow = worksheet.addRow([generatedAt]);
      worksheet.mergeCells('A3:L3');
      metaRow.font = { size: 9, color: { argb: 'FF888888' } };
      metaRow.alignment = { horizontal: 'left' };

      worksheet.addRow([]);

      const headers = [
        'Resource Name', 'Reporting Manager', 'Role / Designation', 'Project Name', 
        'Project Type', 'Client Name', 'Start Date', 'End Date', 'Allocation %', 'Domain', 
        'POC / Initiative', 'Project Status', 'Billable', 'Grade'
      ];
      const headerRow = worksheet.addRow(headers);
      
      worksheet.columns = [
        { width: 25 }, { width: 25 }, { width: 25 }, { width: 25 },
        { width: 15 }, { width: 20 }, { width: 20 }, { width: 20 }, { width: 15 }, { width: 15 },
        { width: 20 }, { width: 15 }, { width: 10 }, { width: 10 },
      ];

      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF4F81BD' },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      });

      const formatName = (str?: string): string => {
        if (!str) return '';
        return str
          .toLowerCase()
          .split(' ')
          .map(word => word.charAt(0).toUpperCase() + word.slice(1))
          .join(' ');
      };

      data.forEach((user, index) => {
        const startRow = worksheet.lastRow.number + 1;
        const allocations = user.allocations || [];

        const fullName = formatName(`${user.firstName} ${user.lastName || ''}`);

        const reportingManager = user.reportingManagerInfo 
            ? formatName(`${user.reportingManagerInfo.firstName} ${user.reportingManagerInfo.lastName || ''}`.trim())
            : '—';

        const functionalManager = user.functionalManagerInfo 
            ? `${user.functionalManager.firstName} ${user.functionalManager.lastName || ''}`.trim() 
            : '—';

        if (allocations.length === 0) {
          worksheet.addRow([fullName, reportingManager, '—', '—', '—', '—', '—', '—', '—', '—', '—', '—', '—', '—']);
        } else {
          allocations.forEach((alloc) => {
          const pocName = alloc.pocInfo 
            ? formatName(`${alloc.pocInfo.firstName} ${alloc.pocInfo.lastName || ''}`.trim())
            : '-';

          worksheet.addRow([
            fullName,
            reportingManager,
            alloc.projectRole || '—',
            alloc.project?.name || '—',
            alloc.project?.category || '—',
            alloc.project?.clientName || '—',
            alloc.startDate,
            alloc.endDate,
            `${alloc.allocationPercentage}%`,
            alloc.project?.domain || '—',
            pocName,
            alloc.computedStatus || '—',
            alloc.project?.billable ? 'Yes' : 'No',
            alloc.grade || '—' 
          ]);
        });

          const endRow = worksheet.lastRow.number;

          if (endRow > startRow) {
            [ 'A', 'B'].forEach((col) => {
              worksheet.mergeCells(`${col}${startRow}:${col}${endRow}`);
              worksheet.getCell(`${col}${startRow}`).alignment = { 
                vertical: 'middle', 
                horizontal: 'left' 
              };
            });
          }
        }
      });

      const lastRowNumber = worksheet.lastRow.number;

      for (let i = 5; i <= lastRowNumber; i++) {
        const row = worksheet.getRow(i);
        
        for (let j = 1; j <= 14; j++) {
          const cell = row.getCell(j);
          
          cell.border = {
            top: { style: 'thin' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' }
          };
        }
      }

      const buffer = await workbook.xlsx.writeBuffer();
      return buffer as unknown as Buffer;

    } catch (error) {
      console.error('Error generating Excel file:', error);
      throw new InternalServerErrorException('Failed to generate the Excel report.');
    }
  }
  

  async generateProjectExcel(query: any): Promise<Buffer> {
    try {
    const { startDate, endDate, search, domain, category, status, role } = query;
      
    const projects = await this.resourceRepository.getProjectAllocationData({
      ...query,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
    });

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Project Allocations');

    const titleRow = worksheet.addRow(['PROJECT ALLOCATION REPORT']);
    worksheet.mergeCells('A1:L1');
    titleRow.font = { bold: true, size: 16 };
    titleRow.alignment = { horizontal: 'center', vertical: 'middle' };
    titleRow.height = 30;

    const filterParts = [];
    if (startDate || endDate) filterParts.push(`Date: ${startDate || 'N/A'} - ${endDate || 'N/A'}`);
    if (search) filterParts.push(`Search: "${search}"`);
    if (domain) filterParts.push(`Domain: ${domain}`);
    if (category) filterParts.push(`Category: ${category}`);
    if (status) filterParts.push(`Status: ${status}`);
    if (role) filterParts.push(`Role: ${role}`);

    const filterText = filterParts.length > 0 ? filterParts.join(' | ') : 'None';
    const filterRow = worksheet.addRow([`Active Filters: ${filterText}`]);
    worksheet.mergeCells('A2:L2');
    filterRow.font = { italic: true, color: { argb: 'FF444444' } };
    filterRow.alignment = { horizontal: 'left' };

    const metaRow = worksheet.addRow([`Generated on: ${new Date().toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata'
    })}`]);
    worksheet.mergeCells('A3:L3');
    metaRow.font = { size: 9, color: { argb: 'FF888888' } };

    worksheet.addRow([]);

    const headers = [
      'Project Name', 'Client Name', 'POC', 'Status', 'Start Date', 'End Date', 
      'Resource Name', 'Project Role', 'Allocation %', 'Billable',
      'Category', 'Domain', 'Allocation Start Date', 'Allocation End Date'
    ];
    const headerRow = worksheet.addRow(headers);

    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F81BD' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    worksheet.columns = [
      { width: 25 }, { width: 20 }, { width: 20 }, { width: 15 }, { width: 15 }, { width: 15 },
      { width: 25 }, { width: 20 }, { width: 15 }, { width: 12 },
      { width: 15 }, { width: 15 }, { width: 20 }, { width: 20 }
    ];

    const capitalize = (s = '') =>
      s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

    const formatName = (u: any) =>
      u
        ? `${capitalize(u.firstName)} ${u.lastName ? capitalize(u.lastName) : ''}`.trim()
        : '—';

    projects.forEach((proj) => {
      const startRow = worksheet.lastRow.number + 1;
      const resources = proj.resourceAllocations || [];
      const baseData = [proj.name, proj.clientName || '—', formatName(proj.pocInfo), capitalize(proj.status) || '—', proj.startDate, proj.endDate];

      if (resources.length === 0) {
        worksheet.addRow([...baseData, 'No Resources', '—', '0%', proj.billable ? 'Yes' : 'No', proj.category, proj.domain, '—', '—']);
      } else {
        resources.forEach((alloc: any) => {
          worksheet.addRow([
            ...baseData,
            formatName(alloc.userInfo),
            alloc.projectRole || '—',
            `${alloc.allocationPercentage}%`,
            proj.billable ? 'Yes' : 'No',
            proj.category || '—',
            proj.domain || '—',
            alloc.startDate ? alloc.startDate : '—',
            alloc.endDate ? alloc.endDate : '—',
          ]);
        });

        const endRow = worksheet.lastRow.number;
        if (endRow > startRow) {
          ['A', 'B', 'C', 'D', 'E', 'F'].forEach((col) => {
            worksheet.mergeCells(`${col}${startRow}:${col}${endRow}`);
            worksheet.getCell(`${col}${startRow}`).alignment = { vertical: 'middle', horizontal: 'left' };
          });
        }
      }
    });

    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber >= 5) {
        row.eachCell((cell) => {
          cell.border = {
            top: { style: 'thin' }, left: { style: 'thin' },
            bottom: { style: 'thin' }, right: { style: 'thin' }
          };
        });
      }
    });

    const buffer = await workbook.xlsx.writeBuffer();
    return buffer as unknown as Buffer; 

    } catch (error) {
      console.error('Error generating Excel file:', error);
      throw new InternalServerErrorException('Failed to generate the Excel report.');
    }
}

  async createProject(createProjectDto: CreateProjectDto): Promise<Project> {
    const { startDate, endDate, name } = createProjectDto;

    const isDuplicate = await this.resourceRepository.isNameDuplicate(name);
    if (isDuplicate) {
      throw new BadRequestException(`Project name is already taken.`);
    }

    const start = new Date(startDate);
    const end = new Date(endDate);
    if (start >= end) {
      throw new BadRequestException('Project end date must be after the start date');
    }

    return this.resourceRepository.createProject(createProjectDto);
  }

  async findAllProjects(filters: { 
    page?: number; 
    limit?: number; 
    search?: string; 
    domain?: string;
    category?: string;
    startDate?: string;
    endDate?: string;
    status?: string;
  }) {
    const { page, limit, search, domain, category, status, startDate, endDate } = filters;
    const filter: any = {};
    
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } }, 
        { clientName: { $regex: search, $options: 'i' } },
      ];
    }

    if (domain) filter.domain = domain;
    if (category) filter.category = category;
    if (status) filter.status = status;

    if (startDate || endDate) {
      filter.$and = [];
      if (startDate) {
        filter.$and.push({ endDate: { $gte: new Date(startDate) } });
      }
      if (endDate) {
        filter.$and.push({ startDate: { $lte: new Date(endDate) } });
      }
    }

    const pageNumber = page && page > 0 ? Number(page) : 1;
    const limitNumber = limit && limit > 0 ? Number(limit) : 10;
    const skip = (pageNumber - 1) * limitNumber;

    const { results, total } = await this.resourceRepository.findAllProject(filter, skip, limitNumber);

    return {
      data: results,
      pagination: {
        page: pageNumber,
        limit: limitNumber,
        total,
        totalPages: Math.ceil(total / limitNumber),
      },
    };
  }

  async findProjectById(id: string): Promise<Project> {

    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid Project ID format');
    }

    const [project, allocatedResources] = await Promise.all([
      this.resourceRepository.findByProjectId(id),
      this.resourceRepository.findAllocatedResources(id)
    ]);

    if (!project) {
      throw new NotFoundException(`Project with ID ${id} not found`);
    }

    return {
      ...project.toObject ? project.toObject() : project,
      allocatedResources: allocatedResources || []
    };
  }

  async updateProject(
    id: string, 
    dto: Partial<UpdateProjectDto> & { allocatedResources?: any[] }
  ): Promise<any> {
    const { allocatedResources, poc, ...projectData } = dto;
    let warningMessage = null;

    const isDuplicate = await this.resourceRepository.isNameDuplicate(projectData.name, id);
    if (isDuplicate) {
      throw new BadRequestException(`Project name is already taken.`);
    }

    const existingProject = await this.resourceRepository.findByProjectId(id);
    if (!existingProject) {
      throw new NotFoundException(`Project with ID not found`);
    }
  
    const projStart = projectData.startDate
      ? new Date(projectData.startDate)
      : new Date(existingProject.startDate);

    const projEnd = projectData.endDate
      ? new Date(projectData.endDate)
      : new Date(existingProject.endDate);

    if (projStart > projEnd) {
      throw new BadRequestException('The project start date cannot be after the end date.');
    }

    if (allocatedResources && allocatedResources.length > 0) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const seenActiveUsers = new Set<string>();
     
      for (const resource of allocatedResources) {
        const uId = resource.userId.toString();
        const sDate = new Date(resource.startDate);
        sDate.setHours(0, 0, 0, 0);
        const eDate = new Date(resource.endDate);
 
        if (sDate >= eDate) {
          throw new BadRequestException(
            `Invalid date range for resource. End date must be after start date.`
          );
        }

        if (eDate >= today) {
          if (seenActiveUsers.has(uId)) {
            throw new BadRequestException(
              `Resource ${uId} cannot have two active allocations at the same time.`
            );
          }
          seenActiveUsers.add(uId);
        }
      }

      for (const resource of allocatedResources) {
        const resStart = new Date(resource.startDate);
        const resEnd = new Date(resource.endDate);
        const allocationPercentage = Number(resource.allocationPercentage);

        if (resStart >= resEnd) {
          throw new BadRequestException(
            `Invalid date range for resource. End date must be after start date.`
          );
        }

        if (resStart < projStart || resEnd > projEnd) {
          throw new BadRequestException(
            `Please select valid start and end date for allocation. Resource dates must be within project timeline.`
          );
        }

        const currentTotal = await this.resourceRepository.getUserCurrentTotalAllocation(
          new Types.ObjectId(resource.userId),
          new Types.ObjectId(id) 
        );

        
        if (currentTotal + allocationPercentage > 100) {
          warningMessage = `User capacity reached ${currentTotal + allocationPercentage}%. 100% limit exceeded.`;
        }
      }
    }

    if (poc) {
      const isValid = await this.resourceRepository.isValidEmployee(poc);
      
      if (!isValid) {
        throw new BadRequestException(
          `The selected Point of Contact (POC) is not a valid employee.`
        );
      }
    }

    if (projectData.status === 'in-active') {

      if (!projectData.inActiveReason || projectData.inActiveReason.trim() === '') {
        throw new BadRequestException(
          'Please provide an in-active reason for status in-active.'
        );
      }
    
      if (allocatedResources && allocatedResources.length > 0) {
        const today = new Date();
        today.setHours(0, 0, 0, 0); 

        const hasActiveAllocations = allocatedResources.some(resource => {
          const resourceEndDate = new Date(resource.endDate);
          return resourceEndDate >= today;
        });
      
        if (hasActiveAllocations) {
          throw new BadRequestException(
            'Cannot set project status to in-active while providing current resource allocations.'
          );
        }
      }
    
      const existingAllocations = await this.resourceRepository.findAllocatedResources(id);
      if (existingAllocations && existingAllocations.length > 0) {
        throw new BadRequestException(
          'Cannot deactivate project because it still has active resource allocations. Please remove or end allocations first.'
        );
      }
    }
    
    const projectToUpdate = {
      ...projectData,
      poc: new Types.ObjectId(poc)
    };

    const updatedProject = await this.resourceRepository.updateProject(id, projectToUpdate as Required<UpdateProjectDto> );
    if (!updatedProject) {
      throw new NotFoundException(`Project with ID not found`);
    }

    if (allocatedResources && allocatedResources.length > 0) {
      const resourcesToProcess = allocatedResources.map(res => ({
        ...res,
        userId: new Types.ObjectId(res.userId),
        projectId: new Types.ObjectId(id),
      }));
      await this.resourceRepository.bulkUpsert(resourcesToProcess);
    }

    return {
      success: true,
      data: updatedProject,
      message: warningMessage || 'Allocation saved successfully'
    };
  }

  async deleteProject(id: string): Promise<Project> {
    const hasAllocations = await this.resourceRepository.hasAllocations(id);
  
    if (hasAllocations) {
      throw new BadRequestException(
        'This project cannot be deleted because it has active resource allocations assigned to it.'
      );
    }

    const deletedProject = await this.resourceRepository.deleteProject(id);
    if (!deletedProject) {
      throw new NotFoundException(`Project with ID ${id} not found`);
    }
    return deletedProject;
  }

  async getProjectDropdown() {
    return this.resourceRepository.getProjectDropdown();
  }

  async findAllocatedResources(projectId: string): Promise<AllocatedResourceResponse[]> {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new BadRequestException('Invalid Project ID format');
    }

    const resources = await this.resourceRepository.findAllocatedResources(projectId);

    return resources as unknown as AllocatedResourceResponse[];
  }

  async getAnalytics() {
    const currentYear = new Date().getFullYear();
 
    const [domainRes, priorityRes, roleRes]: FilterResponse[] = await Promise.all([
      this.filtersService.findByCategoryCode('project_domain'),
      this.filtersService.findByCategoryCode('project_priority'),
      this.filtersService.findByCategoryCode('project_role'),
    ]);
 
    const masterDomains = Array.isArray(domainRes) ? domainRes : domainRes.data;
    const masterPriorities = Array.isArray(priorityRes) ? priorityRes : priorityRes.data;
    const masterRoles = Array.isArray(roleRes) ? roleRes : roleRes.data;
 
    const [stats, classification, deadlines, teamData]: [BasicStats, Classification[], Deadline[], ProjectTeamData[]] = await Promise.all([
      this.resourceRepository.getBasicStats(),
      this.resourceRepository.getClassificationByMonth(currentYear),
      this.resourceRepository.getUpcomingDeadlines(currentYear),
      this.resourceRepository.getTeamSizesAndRoles(),
    ]);
 
    return {
      projectStatus: this.formatDomainStats(stats, masterDomains),
      billing: this.formatBilling(stats),
      classification: this.formatMonthlyClassification(classification, masterPriorities),
      upcomingDeadlines: deadlines,
      teamSizeByProject: teamData.map(t => ({
        projectName: t.name,
        capacity: t.capacity,
        totalCurrentAllocation: t.currentTotalAllocation || 0
      })),
      resourceHeatmap: this.formatHeatmap(teamData, masterRoles),
    };
  }
 
  private formatDomainStats(repoResult: BasicStats, masterDomains: FilterItem[]) {
  const result = {
    totalProjects: 0,
    domainPercentages: {} as Record<string, number>
  };
 
  const domainData = repoResult.domainStats;
 
  const totalCount = (domainData || []).reduce((sum, item) => sum + item.count, 0);
  result.totalProjects = totalCount;
 
  if (totalCount === 0) {
    return result;
  }
 
  const dbCountMap = new Map<string, number>();
  (domainData || []).forEach(item => {
    if (item._id) {
      dbCountMap.set(item._id.toString().toLowerCase(), item.count);
    }
  });
 
  (masterDomains || []).forEach(domain => {
    const code = (domain.filterCode || '').toLowerCase();
    const displayName = domain.displayName || domain.filterCode || 'Unknown';
   
    const count = dbCountMap.get(code) || 0;
   
    const percentage = parseFloat(((count / totalCount) * 100).toFixed(2));
   
    result.domainPercentages[displayName] = percentage;
  });
 
  return result;
}

  private formatBilling(repoResult: BasicStats) {
    const stats = {
      billableCount: 0,
      nonBillableCount: 0,
    };

    repoResult.billingStats.forEach((item: BillingStat) => {
      if (item._id === true) stats.billableCount = item.count;
      if (item._id === false) stats.nonBillableCount = item.count;
    });

    return stats;
  }

  private formatMonthlyClassification(data: Classification[], masterPriorities: FilterItem[]) {
    const fullMonths = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];

    const defaultPriorities: Record<string, number> = {};
    masterPriorities.forEach((p: FilterItem) => {
      const key = (p.filterCode || '').toLowerCase();
      if (key) defaultPriorities[key] = 0;
    });

 
    const result = fullMonths.map(name => ({
      month: name,
      priorities: { ...defaultPriorities } 
    }));

    data.forEach((item: Classification) => {
      const monthIndex = item._id.month - 1;
      const priorityKey = (item._id.priority || '').toLowerCase();

      if (result[monthIndex] && result[monthIndex].priorities.hasOwnProperty(priorityKey)) {
        result[monthIndex].priorities[priorityKey] = item.count;
      }
    });

    return result;
  }

  private formatHeatmap(data: any[], masterRoles: FilterItem[]): RoleHeatmap[] {
    const validProjects = data.filter(p => p.name && p.name.trim().length > 0);
    const roleDisplayNames = masterRoles.map(r => r.displayName);
    
    return validProjects.map(project => {
      const roleData: Record<string, { count: number; users: any[] }> = {};
      
      roleDisplayNames.forEach(name => {
        roleData[name] = { count: 0, users: [] };
      });
    
      project.teamDetails.forEach((member: any) => {
        const normalizedRole = (member.role || '').toLowerCase();
        const masterRole = masterRoles.find(r => r.filterCode.toLowerCase() === normalizedRole);
      
        if (masterRole) {
          const displayName = masterRole.displayName;
          roleData[displayName].count += 1;
          roleData[displayName].users.push({
            name: member.fullName.trim(),
            allocation: member.percentage
          });
        }
      });
    
      const heatmapRow: any = { projectName: project.name.trim() };
      roleDisplayNames.forEach(name => {
        heatmapRow[name] = roleData[name].count;
        heatmapRow[`${name}_meta`] = roleData[name].users;
      });
    
      return heatmapRow as RoleHeatmap;
    });
  }
}