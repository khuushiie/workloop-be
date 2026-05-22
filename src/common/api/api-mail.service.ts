import { Injectable } from "@nestjs/common";
import axios from "axios";

@Injectable()
export class GraphApiClientService {
  async post(url: string, data: any, headers?: any) {
    return axios.post(url, data, { headers });
  }
}
