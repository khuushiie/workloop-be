import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { FilterQuery, Types } from 'mongoose';
import {
  CreateProjectDtoV2,
  CreateResourceAllocationDtoV2,
  ProjectFiltersDtoV2,
  ProjectReportQueryDtoV2,
  ResourceAllocationQueryDtoV2,
  ResourceReportQueryDtoV2,
  UpdateProjectDtoV2,
} from './dto';
import { ProjectV2, ResourceAllocationDocumentV2 } from './schemas';
import { BadRequestException } from 'src/common/exceptions/api.exception';
import { ResourceRepositoryV2 } from './resource-allocation.repository.v2';
import * as ExcelJS from 'exceljs';
import {
  AllocatedResourceResponse,
  AllocationUserInfo,
  BasicStats,
  BillingStat,
  Classification,
  FilterResponse,
  IMasterConfig,
  IResourceAllocation,
  ProjectTeamData,
  ProjectUpdateResponse,
  ResourceAllocationWithUser,
  RoleAccumulator,
  RoleHeatmap,
  TeamMember,
} from './interfaces/';
import { MasterConfigServiceV2, MasterConfigV2 } from '../master-config';

@Injectable()
export class ResourceAllocationServiceV2 {
  constructor(
    private readonly resourceRepository: ResourceRepositoryV2,
    private readonly filtersService: MasterConfigServiceV2,
  ) {}

  async upsertAllocation(dto: CreateResourceAllocationDtoV2, organizationId: string) {
    const { userId, projectId, allocationPercentage, startDate, endDate, id } = dto;

    const start = new Date(startDate);
    const end = new Date(endDate);
    if (start >= end) {
      throw new BadRequestException('End date must be after start date');
    }

    const project = await this.resourceRepository.getProjectDates(
      new Types.ObjectId(projectId),
      organizationId,
    );
    if (!project) {
      throw new NotFoundException('Project not found');
    }

    const projStart = new Date(project.startDate);
    const projEnd = new Date(project.endDate);

    if (start < projStart || end > projEnd) {
      throw new BadRequestException(
        `please select valid start and end date for allocation according to project timeline`,
      );
    }

    const existingOverlap = await this.resourceRepository.findOverlappingProjectAllocation(
      userId,
      projectId,
      start,
      end,
      organizationId,
      id,
    );

    if (existingOverlap) {
      throw new BadRequestException(`This user is already allocated to this project.`);
    }

    const currentTotal = await this.resourceRepository.getUserCurrentTotalAllocation(
      new Types.ObjectId(userId),
      id,
      organizationId,
    );

    let warningMessage = null;
    if (currentTotal + allocationPercentage > 100) {
      warningMessage = `User capacity reached ${currentTotal + allocationPercentage}%. 100% limit exceeded.`;
    }

    const result = await this.resourceRepository.upsert(dto, organizationId, id);

    return {
      success: true,
      data: result,
      message: warningMessage || 'Allocation saved successfully',
    };
  }

  async deleteAllocation(
    id: string,
    organizationId?: string,
  ): Promise<ResourceAllocationDocumentV2> {
    const deletedAllocation = await this.resourceRepository.deleteAllocation(id, organizationId);

    if (!deletedAllocation) {
      throw new NotFoundException(`Resource allocation with ID ${id} not found`);
    }

    return deletedAllocation;
  }

  async findAll(query: ResourceAllocationQueryDtoV2, organizationId?: string) {
    return this.resourceRepository.findAll(query, organizationId);
  }

  async findResourceDetailsById(userId: string, organizationId?: string) {
    const allAllocations = await this.resourceRepository.findAllocationsByUserId(
      userId,
      organizationId,
    );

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

  async bulkUpsertAllocations(dtos: CreateResourceAllocationDtoV2[], organizationId: string) {
    if (!dtos.length) return { success: true, count: 0 };
    for (const dto of dtos) {
      const start = new Date(dto.startDate);
      const end = new Date(dto.endDate);

      if (start >= end) {
        throw new BadRequestException(`End date must be after start date for user ${dto.userId}`);
      }
    }

    const dtosWithOrgId = dtos.map((dto) => {
      const record: CreateResourceAllocationDtoV2 & {
        organizationId?: Types.ObjectId;
      } = { ...dto };
      if (organizationId && Types.ObjectId.isValid(organizationId)) {
        record.organizationId = new Types.ObjectId(organizationId);
      }
      return record;
    });
    const result = await this.resourceRepository.bulkUpsert(dtosWithOrgId, organizationId);

    return {
      message: 'Bulk upsert successful',
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      upsertedCount: result.upsertedCount,
    };
  }

  async getStats(organizationId?: string) {
    try {
      const stats = await this.resourceRepository.getStats(organizationId);
      return stats;
    } catch (error) {
      throw new BadRequestException('Could not fetch resources statistics');
    }
  }

  async getProjectStats(organizationId?: string) {
    try {
      const stats = await this.resourceRepository.getProjectStats(organizationId);
      return stats;
    } catch (error) {
      throw new BadRequestException('Could not fetch projects statistics');
    }
  }

  async generateResourceExcel(
    query: ResourceReportQueryDtoV2,
    organizationId?: string,
  ): Promise<Buffer> {
    try {
      const { startDate, endDate, userIds, search, role } = query;

      const start = startDate ? new Date(startDate) : undefined;
      const end = endDate ? new Date(endDate) : undefined;

      const data = await this.resourceRepository.getResourceAllocationData(
        start,
        end,
        userIds,
        search,
        role,
        organizationId,
      );

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Resource Allocations');

      const titleRow = worksheet.addRow(['RESOURCE ALLOCATION REPORT']);
      worksheet.mergeCells('A1:N1');
      titleRow.font = { bold: true, size: 16 };
      titleRow.alignment = { horizontal: 'center', vertical: 'middle' };
      titleRow.height = 30;

      const filterParts = [];
      if (startDate || endDate)
        filterParts.push(`Date: ${startDate || 'N/A'} to ${endDate || 'N/A'}`);
      if (role) filterParts.push(`Role: ${role}`);
      if (search) filterParts.push(`Search: "${search}"`);
      if (userIds && userIds.length > 0)
        filterParts.push(`Filtered for ${userIds.length} specific users`);

      const activeFilters = filterParts.length > 0 ? filterParts.join(' | ') : 'None';
      const generatedAt = `Generated on: ${new Date().toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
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
        'Resource Name',
        'Reporting Manager',
        'Role / Designation',
        'Project Name',
        'Project Type',
        'Client Name',
        'Start Date',
        'End Date',
        'Allocation %',
        'Domain',
        'POC / Initiative',
        'Project Status',
        'Billable',
        'Grade',
      ];
      const headerRow = worksheet.addRow(headers);

      worksheet.columns = [
        { width: 25 },
        { width: 25 },
        { width: 25 },
        { width: 25 },
        { width: 15 },
        { width: 20 },
        { width: 20 },
        { width: 20 },
        { width: 15 },
        { width: 15 },
        { width: 20 },
        { width: 15 },
        { width: 10 },
        { width: 10 },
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
          .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
          .join(' ');
      };

      data.forEach((user) => {
        const startRow = worksheet.rowCount + 1;
        const allocations = user.allocations || [];

        const fullName = formatName(`${user.firstName} ${user.lastName || ''}`);

        const reportingManager = user.reportingManagerInfo
          ? formatName(
              `${user.reportingManagerInfo.firstName} ${user.reportingManagerInfo.lastName || ''}`.trim(),
            )
          : '—';

        // const functionalManager = user.functionalManagerInfo
        //     ? `${user.functionalManager.firstName} ${user.functionalManager.lastName || ''}`.trim()
        //     : '—';

        if (allocations.length === 0) {
          worksheet.addRow([
            fullName,
            reportingManager,
            '—',
            '—',
            '—',
            '—',
            '—',
            '—',
            '—',
            '—',
            '—',
            '—',
            '—',
            '—',
          ]);
        } else {
          allocations.forEach((alloc: IResourceAllocation) => {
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
              alloc.grade || '—',
            ]);
          });

          const endRow = worksheet.rowCount;

          if (endRow > startRow) {
            ['A', 'B'].forEach((col) => {
              worksheet.mergeCells(`${col}${startRow}:${col}${endRow}`);
              worksheet.getCell(`${col}${startRow}`).alignment = {
                vertical: 'middle',
                horizontal: 'left',
              };
            });
          }
        }
      });

      const lastRowNumber = worksheet.rowCount;

      for (let i = 5; i <= lastRowNumber; i++) {
        const row = worksheet.getRow(i);

        for (let j = 1; j <= 14; j++) {
          const cell = row.getCell(j);

          cell.border = {
            top: { style: 'thin' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' },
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

  async generateProjectExcel(
    query: ProjectReportQueryDtoV2,
    organizationId?: string,
  ): Promise<Buffer> {
    try {
      const { startDate, endDate, search, domain, category, status, role } = query;

      const projects = await this.resourceRepository.getProjectAllocationData(
        {
          ...query,
          startDate: startDate ? new Date(startDate) : undefined,
          endDate: endDate ? new Date(endDate) : undefined,
        },
        organizationId,
      );

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Project Allocations');

      const titleRow = worksheet.addRow(['PROJECT ALLOCATION REPORT']);
      worksheet.mergeCells('A1:L1');
      titleRow.font = { bold: true, size: 16 };
      titleRow.alignment = { horizontal: 'center', vertical: 'middle' };
      titleRow.height = 30;

      const filterParts = [];
      if (startDate || endDate)
        filterParts.push(`Date: ${startDate || 'N/A'} - ${endDate || 'N/A'}`);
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

      const metaRow = worksheet.addRow([
        `Generated on: ${new Date().toLocaleDateString('en-CA', {
          timeZone: 'Asia/Kolkata',
        })}`,
      ]);
      worksheet.mergeCells('A3:L3');
      metaRow.font = { size: 9, color: { argb: 'FF888888' } };

      worksheet.addRow([]);

      const headers = [
        'Project Name',
        'Client Name',
        'POC',
        'Status',
        'Start Date',
        'End Date',
        'Resource Name',
        'Project Role',
        'Allocation %',
        'Billable',
        'Category',
        'Domain',
        'Allocation Start Date',
        'Allocation End Date',
      ];
      const headerRow = worksheet.addRow(headers);

      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF4F81BD' },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      });

      worksheet.columns = [
        { width: 25 },
        { width: 20 },
        { width: 20 },
        { width: 15 },
        { width: 15 },
        { width: 15 },
        { width: 25 },
        { width: 20 },
        { width: 15 },
        { width: 12 },
        { width: 15 },
        { width: 15 },
        { width: 20 },
        { width: 20 },
      ];

      const capitalize = (s = '') => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

      const formatName = (u: AllocationUserInfo) =>
        u ? `${capitalize(u.firstName)} ${u.lastName ? capitalize(u.lastName) : ''}`.trim() : '—';

      projects.forEach((proj) => {
        const startRow = worksheet.rowCount + 1;
        const resources = proj.resourceAllocations || [];
        const baseData = [
          proj.name,
          proj.clientName || '—',
          formatName(proj.pocInfo),
          capitalize(proj.status) || '—',
          proj.startDate,
          proj.endDate,
        ];

        if (resources.length === 0) {
          worksheet.addRow([
            ...baseData,
            'No Resources',
            '—',
            '0%',
            proj.billable ? 'Yes' : 'No',
            proj.category,
            proj.domain,
            '—',
            '—',
          ]);
        } else {
          resources.forEach((alloc: ResourceAllocationWithUser) => {
            worksheet.addRow([
              ...baseData,
              formatName(alloc.userInfo),
              alloc.roleDisplayName || '—',
              `${alloc.allocationPercentage}%`,
              proj.billable ? 'Yes' : 'No',
              proj.category || '—',
              proj.domain || '—',
              alloc.startDate ? alloc.startDate : '—',
              alloc.endDate ? alloc.endDate : '—',
            ]);
          });

          const endRow = worksheet.rowCount;
          if (endRow > startRow) {
            ['A', 'B', 'C', 'D', 'E', 'F'].forEach((col) => {
              worksheet.mergeCells(`${col}${startRow}:${col}${endRow}`);
              worksheet.getCell(`${col}${startRow}`).alignment = {
                vertical: 'middle',
                horizontal: 'left',
              };
            });
          }
        }
      });

      worksheet.eachRow((row, rowNumber) => {
        if (rowNumber >= 5) {
          row.eachCell((cell) => {
            cell.border = {
              top: { style: 'thin' },
              left: { style: 'thin' },
              bottom: { style: 'thin' },
              right: { style: 'thin' },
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

  async createProject(
    createProjectDto: CreateProjectDtoV2,
    organizationId: string,
  ): Promise<ProjectV2> {
    const { startDate, endDate, name } = createProjectDto;

    const isDuplicate = await this.resourceRepository.isNameDuplicate(name, organizationId);
    if (isDuplicate) {
      throw new BadRequestException(`Project name is already taken.`);
    }

    const start = new Date(startDate);
    const end = new Date(endDate);
    if (start >= end) {
      throw new BadRequestException('Project end date must be after the start date');
    }

    return this.resourceRepository.createProject(createProjectDto, organizationId);
  }

  async findAllProjects(filters: ProjectFiltersDtoV2, organizationId?: string) {
    const { page, limit, search, domain, category, status, startDate, endDate } = filters;
    const filter: FilterQuery<ProjectV2> = {};
    if (organizationId && Types.ObjectId.isValid(organizationId)) {
      filter.organizationId = new Types.ObjectId(organizationId);
    }

    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { clientName: { $regex: search, $options: 'i' } },
      ];
    }

    if (domain) filter.domain = domain;
    if (category) filter.category = category;
    if (status) filter.status = new Types.ObjectId(status);

    if (startDate || endDate) {
      filter.$and = filter.$and || [];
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

    const { results, total } = await this.resourceRepository.findAllProject(
      filter,
      skip,
      limitNumber,
      organizationId,
    );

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

  async findProjectById(id: string, organizationId?: string): Promise<ProjectV2> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid Project ID format');
    }

    const [project, allocatedResources] = await Promise.all([
      this.resourceRepository.findByProjectId(id, organizationId),
      this.resourceRepository.findAllocatedResources(id, organizationId),
    ]);

    if (!project) {
      throw new NotFoundException(`Project with ID ${id} not found`);
    }

    return {
      ...(project.toObject ? project.toObject() : project),
      allocatedResources: allocatedResources || [],
    };
  }

  async updateProject(
    id: string,
    dto: UpdateProjectDtoV2,
    organizationId?: string,
  ): Promise<ProjectUpdateResponse> {
    const { allocatedResources, poc, ...projectData } = dto;
    let warningMessage = null;

    const isDuplicate = await this.resourceRepository.isNameDuplicate(
      projectData.name,
      organizationId,
      id,
    );
    if (isDuplicate) {
      throw new BadRequestException(`Project name is already taken.`);
    }

    const existingProject = await this.resourceRepository.findByProjectId(id, organizationId);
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
      const userMap = new Map<string, { start: Date; end: Date }[]>();

      for (const resource of allocatedResources) {
        const uId = resource.userId.toString();
        const sDate = new Date(resource.startDate);
        const eDate = new Date(resource.endDate);

        if (sDate >= eDate) {
          throw new BadRequestException(
            `Invalid date range for resource. End date must be after start date.`,
          );
        }

        let intervals = userMap.get(uId);
        if (!intervals) {
          intervals = [];
          userMap.set(uId, intervals);
        }
        intervals.push({ start: sDate, end: eDate });
      }

      for (const intervals of userMap.values()) {
        if (Array.isArray(intervals)) {
          intervals.sort((a, b) => a.start.getTime() - b.start.getTime());

          for (let i = 0; i < intervals.length - 1; i++) {
            const current = intervals[i];
            const next = intervals[i + 1];

            if (!current || !next) continue;

            if (next.start <= current.end) {
              throw new BadRequestException(`Resource Allocation Timelines cannot overlap.`);
            }
          }
        }
      }

      for (const resource of allocatedResources) {
        const resStart = new Date(resource.startDate);
        const resEnd = new Date(resource.endDate);
        const allocationPercentage = Number(resource.allocationPercentage);

        if (resStart >= resEnd) {
          throw new BadRequestException(
            `Invalid date range for resource. End date must be after start date.`,
          );
        }

        if (resStart < projStart || resEnd > projEnd) {
          throw new BadRequestException(
            `Please select valid start and end date for allocation. Resource dates must be within project timeline.`,
          );
        }

        const currentTotal = await this.resourceRepository.getUserCurrentTotalAllocation(
          new Types.ObjectId(resource.userId),
          new Types.ObjectId(id),
          organizationId,
        );

        if (currentTotal + allocationPercentage > 100) {
          warningMessage = `User capacity reached ${currentTotal + allocationPercentage}%. 100% limit exceeded.`;
        }
      }
    }

    if (poc) {
      const isValid = await this.resourceRepository.isValidEmployee(poc, organizationId);

      if (!isValid) {
        throw new BadRequestException(
          `The selected Point of Contact (POC) is not a valid employee.`,
        );
      }
    }

    const status = await this.resourceRepository.getStatusDisplayName(
      projectData.status,
      organizationId,
    );

    if (status === 'in-active') {
      if (!projectData.inActiveReason || projectData.inActiveReason.trim() === '') {
        throw new BadRequestException('Please provide an in-active reason for status in-active.');
      }

      if (allocatedResources && allocatedResources.length > 0) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const hasActiveAllocations = allocatedResources.some((resource) => {
          const resourceEndDate = new Date(resource.endDate);
          return resourceEndDate >= today;
        });

        if (hasActiveAllocations) {
          throw new BadRequestException(
            'Cannot set project status to in-active while providing current resource allocations.',
          );
        }
      }

      const existingAllocations = await this.resourceRepository.findAllocatedResources(
        id,
        organizationId,
      );
      if (existingAllocations && existingAllocations.length > 0) {
        throw new BadRequestException(
          'Cannot deactivate project because it still has active resource allocations. Please remove or end allocations first.',
        );
      }
    }

    const projectToUpdate = {
      ...projectData,
      poc: new Types.ObjectId(poc),
      ...(organizationId && Types.ObjectId.isValid(organizationId)
        ? { organizationId: new Types.ObjectId(organizationId) }
        : {}),
    };

    const updatedProject = await this.resourceRepository.updateProject(
      id,
      projectToUpdate,
      organizationId,
    );
    if (!updatedProject) {
      throw new NotFoundException(`Project with ID not found`);
    }

    if (allocatedResources && allocatedResources.length > 0) {
      const resourcesToProcess = allocatedResources.map(({ userId, ...resData }) => ({
        ...resData,
        userId: new Types.ObjectId(userId),
        projectId: new Types.ObjectId(id),
        organizationId:
          organizationId && Types.ObjectId.isValid(organizationId)
            ? new Types.ObjectId(organizationId)
            : undefined,
      }));

      await this.resourceRepository.bulkUpsert(resourcesToProcess, organizationId);
    }

    return {
      success: true,
      data: updatedProject,
      message: warningMessage || 'Allocation saved successfully',
    };
  }

  async deleteProject(id: string, organizationId?: string): Promise<ProjectV2> {
    const hasAllocations = await this.resourceRepository.hasAllocations(id, organizationId);

    if (hasAllocations) {
      throw new BadRequestException(
        'This project cannot be deleted because it has active resource allocations assigned to it.',
      );
    }

    const deletedProject = await this.resourceRepository.deleteProject(id, organizationId);
    if (!deletedProject) {
      throw new NotFoundException(`Project with ID ${id} not found`);
    }
    return deletedProject;
  }

  async getProjectDropdown(organizationId?: string) {
    return this.resourceRepository.getProjectDropdown(organizationId);
  }

  async findAllocatedResources(
    projectId: string,
    organizationId?: string,
  ): Promise<AllocatedResourceResponse[]> {
    if (!Types.ObjectId.isValid(projectId)) {
      throw new BadRequestException('Invalid Project ID format');
    }

    const resources = await this.resourceRepository.findAllocatedResources(
      projectId,
      organizationId,
    );

    return resources as unknown as AllocatedResourceResponse[];
  }

  async getAnalytics(organizationId?: string) {
    const responses = await Promise.all([
      this.filtersService.findByCategoryCode('project_domain', organizationId),
      this.filtersService.findByCategoryCode('project_priority', organizationId),
      this.filtersService.findByCategoryCode('project_role', organizationId),
    ]);

    const domainRes = responses[0] ?? [];
    const priorityRes = responses[1] ?? [];
    const roleRes = responses[2] ?? [];

    const masterDomains = this.extractMasterConfigs(domainRes as FilterResponse);
    const masterPriorities = this.extractMasterConfigs(priorityRes as FilterResponse);
    const masterRoles = this.extractMasterConfigs(roleRes as FilterResponse);

    const [stats, classification, deadlines, teamData] = await Promise.all([
      this.resourceRepository.getBasicStats(organizationId),
      this.resourceRepository.getClassificationByMonth(organizationId),
      this.resourceRepository.getUpcomingDeadlines(organizationId),
      this.resourceRepository.getTeamSizesAndRoles(organizationId),
    ]);

    return {
      projectStatus: this.formatDomainStats(stats, masterDomains),
      billing: this.formatBilling(stats),
      classification: this.formatMonthlyClassification(classification, masterPriorities),
      upcomingDeadlines: deadlines,
      teamSizeByProject: teamData.map((t) => ({
        projectName: t.name,
        capacity: t.capacity,
        totalCurrentAllocation: t.currentTotalAllocation || 0,
        resources: (t.teamDetails || []).map((member: TeamMember) => ({
          name: member.fullName,
          percentage: member.percentage,
        })),
      })),
      resourceHeatmap: this.formatHeatmap(teamData, masterRoles),
    };
  }

  private extractMasterConfigs(res: FilterResponse): IMasterConfig[] {
    const data = Array.isArray(res) ? res : res.data;
    return data as IMasterConfig[];
  }

  private formatDomainStats(repoResult: BasicStats, masterDomains: IMasterConfig[]) {
    const result = {
      totalProjects: 0,
      domainPercentages: {} as Record<string, number>,
    };

    const domainData = repoResult.domainStats || [];

    const totalCount = domainData.reduce((sum, item) => sum + item.count, 0);
    result.totalProjects = totalCount;

    if (totalCount === 0) return result;

    const dbCountMap = new Map<string, number>();
    domainData.forEach((item) => {
      if (item._id) {
        dbCountMap.set(item._id.toString(), item.count);
      }
    });

    (masterDomains || []).forEach((domain) => {
      const domainId = domain._id.toString();
      const displayName = domain.displayName || domain.filterCode || 'Unknown';

      const count = dbCountMap.get(domainId) || 0;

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

  private formatMonthlyClassification(data: Classification[], masterPriorities: MasterConfigV2[]) {
    const fullMonths = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];

    const priorityLookup: Record<string, string> = {};
    const defaultPriorities: Record<string, number> = {};
    masterPriorities.forEach((p: MasterConfigV2) => {
      const idStr = p._id?.toString();
      const code = p.filterCode || p.displayName;

      priorityLookup[idStr] = code;
      defaultPriorities[code] = 0;
    });

    const uniqueYears = Array.from(new Set(data.map((item) => item._id.year))).sort(
      (a, b) => a - b,
    );

    if (uniqueYears.length === 0) {
      uniqueYears.push(new Date().getFullYear());
    }

    return uniqueYears.map((year) => {
      const monthsForYear = fullMonths.map((name) => ({
        month: name,
        priorities: { ...defaultPriorities },
      }));

      data
        .filter((item) => item._id.year === year)
        .forEach((item: Classification) => {
          const monthIndex = item._id.month - 1;
          const priorityId = item._id.priority?.toString();

          const filterCodeKey = priorityLookup[priorityId];

          if (
            monthsForYear[monthIndex] &&
            filterCodeKey &&
            monthsForYear[monthIndex].priorities.hasOwnProperty(filterCodeKey)
          ) {
            monthsForYear[monthIndex].priorities[filterCodeKey] = item.count;
          }
        });

      return {
        year,
        months: monthsForYear,
      };
    });
  }

  private formatHeatmap(data: ProjectTeamData[], masterRoles: MasterConfigV2[]): RoleHeatmap[] {
    const validProjects = data.filter((p) => p.name?.trim().length > 0);
    const roleDisplayNames = masterRoles.map((r) => r.displayName);

    return validProjects.map((project) => {
      const roleAccumulator: Record<string, RoleAccumulator> = {};

      roleDisplayNames.forEach((name) => {
        roleAccumulator[name] = { count: 0, users: [] };
      });

      project.teamDetails.forEach((member: TeamMember) => {
        const normalizedRole = (member.role || '').toLowerCase();
        const masterRole = masterRoles.find((r) => r.filterCode.toLowerCase() === normalizedRole);

        if (masterRole) {
          const displayName = masterRole.displayName;
          roleAccumulator[displayName]!.count += 1;
          roleAccumulator[displayName]!.users.push({
            name: member.fullName.trim(),
            allocation: member.percentage,
          });
        }
      });

      const heatmapRow: RoleHeatmap = {
        projectName: project.name.trim(),
      };

      roleDisplayNames.forEach((name) => {
        heatmapRow[name] = roleAccumulator[name]!.count;
        heatmapRow[`${name}_meta`] = roleAccumulator[name]!.users;
      });

      return heatmapRow;
    });
  }
}
