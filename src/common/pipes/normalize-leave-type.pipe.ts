import { ArgumentMetadata, Injectable, PipeTransform } from "@nestjs/common";

@Injectable()
export class NormalizeLeaveTypePipe implements PipeTransform {
  private aliasMap: Record<string, string> = {
    lwp: 'lwp',
  };

  private normalize(value: string | undefined | null): string | undefined {
    if (!value) return value as any;
    const key = String(value).toLowerCase();
    return this.aliasMap[key] ?? key;
  }

  transform(value: any, _metadata: ArgumentMetadata) {
    if (typeof value === "string") {
      return this.normalize(value);
    }
    if (value && typeof value === "object" && "leaveType" in value) {
      return { ...value, leaveType: this.normalize(value.leaveType) };
    }
    return value;
  }
}
