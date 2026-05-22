import { Injectable } from '@nestjs/common';
import axios from 'axios';

@Injectable()
export class GraphApiClientServiceV2 {
  async post<T = unknown, D = unknown>(
    url: string,
    data: D,
    headers?: Record<string, string | number | boolean>,
  ): Promise<ReturnType<typeof axios.post<T>>> {
    return axios.post<T>(url, data, { headers });
  }
}
